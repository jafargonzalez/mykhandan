import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { Gender, Invite, MemoryKind, TreePerson } from '../types';
import { clampString, generateSafeId } from '../utils/media';

const mediaCache = new Map<string, string>();

export async function ensureUserProfile(user: User): Promise<void> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  const safeName = clampString(user.displayName || user.email?.split('@')[0] || 'عضو خانواده', 80);
  const safePhoto = clampString(user.photoURL || '', 500);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        displayName: safeName,
        ...(safePhoto ? { photoUrl: safePhoto } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const existing = snap.data();
      if (existing.displayName !== safeName || (safePhoto && existing.photoUrl !== safePhoto)) {
        await updateDoc(ref, {
          displayName: safeName,
          ...(safePhoto ? { photoUrl: safePhoto } : {}),
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function createFamilySpace(params: {
  user: User;
  familyName: string;
  originCity?: string;
  motto?: string;
  creatorGender: Gender;
}): Promise<string> {
  const { user, familyName, originCity, motto, creatorGender } = params;
  const familyId = generateSafeId('fam');
  const safeFamilyName = clampString(familyName, 80);
  const safeDisplayName = clampString(user.displayName || user.email?.split('@')[0] || 'سازنده شجره‌نامه', 80);
  const safeCity = clampString(originCity, 80);
  const safeMotto = clampString(motto, 160);
  const selfNodeId = generateSafeId('per');

  const batch = writeBatch(db);
  const familyRef = doc(db, 'families', familyId);
  const memberRef = doc(db, 'families', familyId, 'members', user.uid);
  const userMembershipRef = doc(db, 'users', user.uid, 'memberships', familyId);

  batch.set(familyRef, {
    id: familyId,
    name: safeFamilyName,
    ...(safeMotto ? { motto: safeMotto } : {}),
    ...(safeCity ? { originCity: safeCity } : {}),
    creatorId: user.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(memberRef, {
    uid: user.uid,
    displayName: safeDisplayName,
    role: 'creator',
    linkedNodeId: selfNodeId,
    joinedAt: serverTimestamp(),
  });

  batch.set(userMembershipRef, {
    familyId,
    familyName: safeFamilyName,
    role: 'creator',
    joinedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `families/${familyId}`);
  }

  // Create ONLY the creator's own node in the tree
  try {
    await setDoc(doc(db, 'families', familyId, 'people', selfNodeId), {
      id: selfNodeId,
      fullName: safeDisplayName,
      relationLabel: 'بنیان‌گذار شجره‌نامه',
      gender: creatorGender,
      isLiving: true,
      isPlaceholder: false,
      generation: 0,
      parentIds: [],
      linkedUserId: user.uid,
      addedBy: user.uid,
      addedByName: safeDisplayName,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `families/${familyId}/people/${selfNodeId}`);
  }

  return familyId;
}

export async function lookupInvite(inviteCode: string): Promise<Invite | null> {
  const cleanCode = clampString(inviteCode, 64);
  if (!cleanCode || !/^[a-zA-Z0-9_-]+$/.test(cleanCode)) return null;
  const path = `invites/${cleanCode}`;
  try {
    const snap = await getDoc(doc(db, 'invites', cleanCode));
    if (!snap.exists()) return null;
    return snap.data() as Invite;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function joinFamilyViaInvite(user: User, invite: Invite): Promise<void> {
  const safeDisplayName = clampString(user.displayName || user.email?.split('@')[0] || 'عضو جدید', 80);
  const memberRef = doc(db, 'families', invite.familyId, 'members', user.uid);
  const membershipRef = doc(db, 'users', user.uid, 'memberships', invite.familyId);

  try {
    const existingMember = await getDoc(memberRef);
    if (!existingMember.exists()) {
      const batch = writeBatch(db);
      batch.set(memberRef, {
        uid: user.uid,
        displayName: safeDisplayName,
        role: 'editor',
        ...(invite.targetNodeId ? { linkedNodeId: invite.targetNodeId } : {}),
        inviteCodeUsed: invite.code,
        joinedAt: serverTimestamp(),
      });
      batch.set(membershipRef, {
        familyId: invite.familyId,
        familyName: clampString(invite.familyName, 80),
        role: 'editor',
        joinedAt: serverTimestamp(),
      });
      await batch.commit();
    }

    if (invite.targetNodeId) {
      const nodeRef = doc(db, 'families', invite.familyId, 'people', invite.targetNodeId);
      const nodeSnap = await getDoc(nodeRef);
      if (nodeSnap.exists() && !nodeSnap.data().linkedUserId) {
        const nodeData = nodeSnap.data();
        await updateDoc(nodeRef, {
          linkedUserId: user.uid,
          ...(nodeData.isPlaceholder ? { fullName: safeDisplayName, isPlaceholder: false } : {}),
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `families/${invite.familyId}/members/${user.uid}`);
  }
}

export async function createFamilyInvite(params: {
  familyId: string;
  familyName: string;
  user: User;
  targetNode?: TreePerson | null;
}): Promise<Invite> {
  const { familyId, familyName, user, targetNode } = params;
  const code = generateSafeId('inv');
  const safeName = clampString(user.displayName || user.email?.split('@')[0] || 'عضو خانواده', 80);
  const path = `invites/${code}`;

  const payload = {
    code,
    familyId,
    familyName: clampString(familyName, 80),
    ...(targetNode ? { targetNodeId: targetNode.id, targetNodeName: clampString(targetNode.fullName, 80) } : {}),
    createdBy: user.uid,
    createdByName: safeName,
    active: true,
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'invites', code), payload);
    const created = await getDoc(doc(db, 'invites', code));
    return created.data() as Invite;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function toggleInviteActive(code: string, active: boolean): Promise<void> {
  const path = `invites/${code}`;
  try {
    await updateDoc(doc(db, 'invites', code), { active });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function upsertTreePerson(params: {
  familyId: string;
  user: User;
  personId?: string;
  data: {
    fullName: string;
    relationLabel?: string;
    gender: Gender;
    birthYear?: string;
    deathYear?: string;
    isLiving: boolean;
    isPlaceholder?: boolean;
    birthPlace?: string;
    bio?: string;
    generation: number;
    parentIds: string[];
    spouseId?: string;
    avatarData?: string;
  };
}): Promise<string> {
  const { familyId, user, personId, data } = params;
  const id = personId || generateSafeId('per');
  const path = `families/${familyId}/people/${id}`;
  const ref = doc(db, 'families', familyId, 'people', id);
  const safeUser = clampString(user.displayName || user.email?.split('@')[0] || 'عضو خانواده', 80);

  const cleanParentIds = data.parentIds.filter(Boolean).slice(0, 2);
  const cleanFields = {
    fullName: clampString(data.fullName, 80),
    relationLabel: clampString(data.relationLabel, 60),
    gender: data.gender,
    birthYear: clampString(data.birthYear, 16),
    deathYear: data.isLiving ? '' : clampString(data.deathYear, 16),
    isLiving: data.isLiving,
    isPlaceholder: Boolean(data.isPlaceholder),
    birthPlace: clampString(data.birthPlace, 80),
    bio: clampString(data.bio, 600),
    generation: Math.max(-6, Math.min(6, Math.round(data.generation))),
    parentIds: cleanParentIds,
    spouseId: clampString(data.spouseId, 128),
    avatarData: clampString(data.avatarData, 40000),
  };

  try {
    if (personId) {
      await updateDoc(ref, {
        ...cleanFields,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        id,
        ...cleanFields,
        addedBy: user.uid,
        addedByName: safeUser,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    if (cleanFields.spouseId && cleanFields.spouseId !== id) {
      const spouseRef = doc(db, 'families', familyId, 'people', cleanFields.spouseId);
      const spouseSnap = await getDoc(spouseRef);
      if (spouseSnap.exists() && !spouseSnap.data().spouseId) {
        await updateDoc(spouseRef, {
          spouseId: id,
          updatedAt: serverTimestamp(),
        });
      }
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, personId ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export type RelationKey =
  | 'mother'
  | 'father'
  | 'spouse'
  | 'child'
  | 'sister'
  | 'brother'
  | 'mother_in_law'
  | 'father_in_law'
  | 'maternal_grandmother'
  | 'maternal_grandfather'
  | 'paternal_grandmother'
  | 'paternal_grandfather'
  | 'maternal_aunt'
  | 'maternal_uncle'
  | 'paternal_aunt'
  | 'paternal_uncle'
  | 'cousin_maternal'
  | 'cousin_paternal'
  | 'grandchild'
  | 'custom';

export async function createPersonByRelation(params: {
  familyId: string;
  user: User;
  people: TreePerson[];
  anchor: TreePerson;
  relation: RelationKey;
  personData: {
    fullName: string;
    relationLabel?: string;
    gender: Gender;
    birthYear?: string;
    deathYear?: string;
    isLiving: boolean;
    birthPlace?: string;
    bio?: string;
    avatarData?: string;
  };
}): Promise<string> {
  const { familyId, user, people, anchor, relation, personData } = params;
  const safeUser = clampString(user.displayName || user.email?.split('@')[0] || 'عضو خانواده', 80);
  const newId = generateSafeId('per');

  const batch = writeBatch(db);
  const pendingNewDocs = new Map<string, Record<string, unknown>>();

  // Track mutable copies of existing and bridge nodes we might attach parents/spouses to inside the batch
  const nodeMap = new Map<string, { generation: number; parentIds: string[]; spouseId?: string; gender: Gender; relationLabel?: string }>();
  for (const p of people) {
    nodeMap.set(p.id, {
      generation: p.generation,
      parentIds: [...p.parentIds],
      spouseId: p.spouseId || '',
      gender: p.gender,
      relationLabel: p.relationLabel,
    });
  }

  const updateParentIds = (targetId: string, newParentId: string) => {
    const entry = nodeMap.get(targetId);
    if (!entry) return;
    if (entry.parentIds.includes(newParentId) || entry.parentIds.length >= 2) return;
    entry.parentIds.push(newParentId);
    const nextParentIds = entry.parentIds.slice(0, 2);

    const pendingDoc = pendingNewDocs.get(targetId);
    if (pendingDoc) {
      pendingDoc.parentIds = nextParentIds;
      return;
    }

    batch.update(doc(db, 'families', familyId, 'people', targetId), {
      parentIds: nextParentIds,
      updatedAt: serverTimestamp(),
    });
  };

  const setSpouseBoth = (aId: string, bId: string) => {
    const a = nodeMap.get(aId);
    if (a && !a.spouseId) {
      a.spouseId = bId;
      const pendingDoc = pendingNewDocs.get(aId);
      if (pendingDoc) {
        pendingDoc.spouseId = bId;
        return;
      }
      batch.update(doc(db, 'families', familyId, 'people', aId), {
        spouseId: bId,
        updatedAt: serverTimestamp(),
      });
    }
  };

  const createBridgeNode = (opts: {
    label: string;
    gender: Gender;
    generation: number;
    parentIds?: string[];
    spouseId?: string;
  }): string => {
    const bridgeId = generateSafeId('per');
    const clampedGen = Math.max(-6, Math.min(6, opts.generation));
    const pIds = (opts.parentIds || []).slice(0, 2);
    nodeMap.set(bridgeId, {
      generation: clampedGen,
      parentIds: pIds,
      spouseId: opts.spouseId || '',
      gender: opts.gender,
      relationLabel: opts.label,
    });
    pendingNewDocs.set(bridgeId, {
      id: bridgeId,
      fullName: opts.label,
      relationLabel: opts.label,
      gender: opts.gender,
      isLiving: true,
      isPlaceholder: true,
      generation: clampedGen,
      parentIds: pIds,
      spouseId: opts.spouseId || '',
      addedBy: user.uid,
      addedByName: safeUser,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return bridgeId;
  };

  const findOrCreateParent = (childId: string, side: Gender, defaultLabel: string): string => {
    const child = nodeMap.get(childId);
    if (!child) return '';
    for (const pid of child.parentIds) {
      const parent = nodeMap.get(pid);
      if (parent && parent.gender === side) {
        return pid;
      }
    }
    const otherParentId = child.parentIds.find((pid) => {
      const other = nodeMap.get(pid);
      return other && !other.spouseId;
    });
    const bridgeId = createBridgeNode({
      label: defaultLabel,
      gender: side,
      generation: child.generation - 1,
      spouseId: otherParentId || '',
    });
    updateParentIds(childId, bridgeId);
    if (otherParentId) {
      setSpouseBoth(otherParentId, bridgeId);
    }
    return bridgeId;
  };

  const ensureAnyParent = (childId: string, label: string, gender: Gender): string => {
    const child = nodeMap.get(childId);
    if (!child) return '';
    if (child.parentIds.length > 0) return child.parentIds[0];
    const bridgeId = createBridgeNode({
      label,
      gender,
      generation: child.generation - 1,
    });
    updateParentIds(childId, bridgeId);
    return bridgeId;
  };

  // Helper to fill an existing empty placeholder slot instead of creating a duplicate
  const findExistingPlaceholderParent = (childId: string, gender: Gender): TreePerson | undefined => {
    const child = nodeMap.get(childId);
    if (!child) return undefined;
    return people.find(
      (p) => child.parentIds.includes(p.id) && p.isPlaceholder && p.gender === gender
    );
  };

  const fillPlaceholder = async (placeholder: TreePerson): Promise<string> => {
    return upsertTreePerson({
      familyId,
      user,
      personId: placeholder.id,
      data: {
        fullName: personData.fullName,
        relationLabel: personData.relationLabel || placeholder.relationLabel,
        gender: personData.gender,
        birthYear: personData.birthYear,
        deathYear: personData.deathYear,
        isLiving: personData.isLiving,
        isPlaceholder: false,
        birthPlace: personData.birthPlace,
        bio: personData.bio,
        generation: placeholder.generation,
        parentIds: placeholder.parentIds,
        spouseId: placeholder.spouseId,
        avatarData: personData.avatarData,
      },
    });
  };

  let targetGeneration = anchor.generation;
  let targetParentIds: string[] = [];
  let targetSpouseId = '';

  switch (relation) {
    case 'mother': {
      const existingPh = findExistingPlaceholderParent(anchor.id, 'female');
      if (existingPh) return fillPlaceholder(existingPh);
      targetGeneration = anchor.generation - 1;
      updateParentIds(anchor.id, newId);
      const existingFather = anchor.parentIds.find((pid) => nodeMap.get(pid)?.gender === 'male');
      if (existingFather && !nodeMap.get(existingFather)?.spouseId) {
        targetSpouseId = existingFather;
        setSpouseBoth(existingFather, newId);
      }
      break;
    }
    case 'father': {
      const existingPh = findExistingPlaceholderParent(anchor.id, 'male');
      if (existingPh) return fillPlaceholder(existingPh);
      targetGeneration = anchor.generation - 1;
      updateParentIds(anchor.id, newId);
      const existingMother = anchor.parentIds.find((pid) => nodeMap.get(pid)?.gender === 'female');
      if (existingMother && !nodeMap.get(existingMother)?.spouseId) {
        targetSpouseId = existingMother;
        setSpouseBoth(existingMother, newId);
      }
      break;
    }
    case 'spouse': {
      targetGeneration = anchor.generation;
      targetSpouseId = anchor.id;
      setSpouseBoth(anchor.id, newId);
      break;
    }
    case 'mother_in_law':
    case 'father_in_law': {
      // In-law parents attach to the anchor's SPOUSE, never to the anchor.
      const side: Gender = relation === 'mother_in_law' ? 'female' : 'male';
      const otherSide: Gender = side === 'female' ? 'male' : 'female';
      const spouseId =
        anchor.spouseId && nodeMap.get(anchor.spouseId) ? anchor.spouseId : '';
      const inLawChildId =
        spouseId ||
        createBridgeNode({
          label: 'همسر (جایگاه خالی)',
          gender: anchor.gender === 'male' ? 'female' : 'male',
          generation: anchor.generation,
          spouseId: anchor.id,
        });
      if (!spouseId) setSpouseBoth(anchor.id, inLawChildId);
      const existingPh = findExistingPlaceholderParent(inLawChildId, side);
      if (existingPh) return fillPlaceholder(existingPh);
      targetGeneration = anchor.generation - 1;
      updateParentIds(inLawChildId, newId);
      const inLawChildNode = nodeMap.get(inLawChildId);
      const otherInLawParent = inLawChildNode?.parentIds.find(
        (pid) => nodeMap.get(pid)?.gender === otherSide
      );
      if (otherInLawParent && !nodeMap.get(otherInLawParent)?.spouseId) {
        targetSpouseId = otherInLawParent;
        setSpouseBoth(otherInLawParent, newId);
      }
      break;
    }
    case 'child': {
      targetGeneration = anchor.generation + 1;
      targetParentIds = anchor.spouseId ? [anchor.id, anchor.spouseId] : [anchor.id];
      break;
    }
    case 'sister':
    case 'brother': {
      targetGeneration = anchor.generation;
      if (anchor.parentIds.length > 0) {
        targetParentIds = [...anchor.parentIds].slice(0, 2);
      } else {
        const bridgeParentId = ensureAnyParent(anchor.id, 'مادر یا پدر', 'female');
        targetParentIds = [bridgeParentId];
      }
      break;
    }
    case 'maternal_grandmother': {
      const motherId = findOrCreateParent(anchor.id, 'female', 'مادر');
      const existingPh = findExistingPlaceholderParent(motherId, 'female');
      if (existingPh && people.some((p) => p.id === motherId)) {
        return fillPlaceholder(existingPh);
      }
      targetGeneration = anchor.generation - 2;
      updateParentIds(motherId, newId);
      const motherNode = nodeMap.get(motherId);
      const matGrandpa = motherNode?.parentIds.find((pid) => nodeMap.get(pid)?.gender === 'male');
      if (matGrandpa && !nodeMap.get(matGrandpa)?.spouseId) {
        targetSpouseId = matGrandpa;
        setSpouseBoth(matGrandpa, newId);
      }
      break;
    }
    case 'maternal_grandfather': {
      const motherId = findOrCreateParent(anchor.id, 'female', 'مادر');
      const existingPh = findExistingPlaceholderParent(motherId, 'male');
      if (existingPh && people.some((p) => p.id === motherId)) {
        return fillPlaceholder(existingPh);
      }
      targetGeneration = anchor.generation - 2;
      updateParentIds(motherId, newId);
      const motherNode = nodeMap.get(motherId);
      const matGrandma = motherNode?.parentIds.find((pid) => nodeMap.get(pid)?.gender === 'female');
      if (matGrandma && !nodeMap.get(matGrandma)?.spouseId) {
        targetSpouseId = matGrandma;
        setSpouseBoth(matGrandma, newId);
      }
      break;
    }
    case 'paternal_grandmother': {
      const fatherId = findOrCreateParent(anchor.id, 'male', 'پدر');
      const existingPh = findExistingPlaceholderParent(fatherId, 'female');
      if (existingPh && people.some((p) => p.id === fatherId)) {
        return fillPlaceholder(existingPh);
      }
      targetGeneration = anchor.generation - 2;
      updateParentIds(fatherId, newId);
      const fatherNode = nodeMap.get(fatherId);
      const patGrandpa = fatherNode?.parentIds.find((pid) => nodeMap.get(pid)?.gender === 'male');
      if (patGrandpa && !nodeMap.get(patGrandpa)?.spouseId) {
        targetSpouseId = patGrandpa;
        setSpouseBoth(patGrandpa, newId);
      }
      break;
    }
    case 'paternal_grandfather': {
      const fatherId = findOrCreateParent(anchor.id, 'male', 'پدر');
      const existingPh = findExistingPlaceholderParent(fatherId, 'male');
      if (existingPh && people.some((p) => p.id === fatherId)) {
        return fillPlaceholder(existingPh);
      }
      targetGeneration = anchor.generation - 2;
      updateParentIds(fatherId, newId);
      const fatherNode = nodeMap.get(fatherId);
      const patGrandma = fatherNode?.parentIds.find((pid) => nodeMap.get(pid)?.gender === 'female');
      if (patGrandma && !nodeMap.get(patGrandma)?.spouseId) {
        targetSpouseId = patGrandma;
        setSpouseBoth(patGrandma, newId);
      }
      break;
    }
    case 'maternal_aunt':
    case 'maternal_uncle': {
      targetGeneration = anchor.generation - 1;
      const motherId = findOrCreateParent(anchor.id, 'female', 'مادر');
      const matGrandparentId = ensureAnyParent(motherId, 'مادربزرگ یا پدربزرگ مادری', 'female');
      const motherNode = nodeMap.get(motherId);
      targetParentIds =
        motherNode && motherNode.parentIds.length > 0
          ? [...motherNode.parentIds].slice(0, 2)
          : [matGrandparentId];
      break;
    }
    case 'paternal_aunt':
    case 'paternal_uncle': {
      targetGeneration = anchor.generation - 1;
      const fatherId = findOrCreateParent(anchor.id, 'male', 'پدر');
      const patGrandparentId = ensureAnyParent(fatherId, 'پدربزرگ یا مادربزرگ پدری', 'male');
      const fatherNode = nodeMap.get(fatherId);
      targetParentIds =
        fatherNode && fatherNode.parentIds.length > 0
          ? [...fatherNode.parentIds].slice(0, 2)
          : [patGrandparentId];
      break;
    }
    case 'cousin_maternal': {
      targetGeneration = anchor.generation;
      const motherId = findOrCreateParent(anchor.id, 'female', 'مادر');
      const matGrandparentId = ensureAnyParent(motherId, 'مادربزرگ یا پدربزرگ مادری', 'female');
      const auntOrUncleId = createBridgeNode({
        label: 'خاله یا دایی',
        gender: 'female',
        generation: anchor.generation - 1,
        parentIds: [matGrandparentId],
      });
      targetParentIds = [auntOrUncleId];
      break;
    }
    case 'cousin_paternal': {
      targetGeneration = anchor.generation;
      const fatherId = findOrCreateParent(anchor.id, 'male', 'پدر');
      const patGrandparentId = ensureAnyParent(fatherId, 'پدربزرگ یا مادربزرگ پدری', 'male');
      const auntOrUncleId = createBridgeNode({
        label: 'عمه یا عمو',
        gender: 'male',
        generation: anchor.generation - 1,
        parentIds: [patGrandparentId],
      });
      targetParentIds = [auntOrUncleId];
      break;
    }
    case 'grandchild': {
      targetGeneration = anchor.generation + 2;
      const existingChild = people.find((p) => p.parentIds.includes(anchor.id));
      if (existingChild) {
        targetParentIds = [existingChild.id];
      } else {
        const childBridgeId = createBridgeNode({
          label: 'فرزند (جایگاه خالی)',
          gender: 'female',
          generation: anchor.generation + 1,
          parentIds: anchor.spouseId ? [anchor.id, anchor.spouseId] : [anchor.id],
        });
        targetParentIds = [childBridgeId];
      }
      break;
    }
    default: {
      targetGeneration = anchor.generation;
      break;
    }
  }

  pendingNewDocs.forEach((docPayload, bridgeId) => {
    batch.set(doc(db, 'families', familyId, 'people', bridgeId), docPayload);
  });

  const clampedTargetGen = Math.max(-6, Math.min(6, targetGeneration));
  batch.set(doc(db, 'families', familyId, 'people', newId), {
    id: newId,
    fullName: clampString(personData.fullName, 80),
    relationLabel: clampString(personData.relationLabel, 60),
    gender: personData.gender,
    birthYear: clampString(personData.birthYear, 16),
    deathYear: personData.isLiving ? '' : clampString(personData.deathYear, 16),
    isLiving: personData.isLiving,
    isPlaceholder: false,
    birthPlace: clampString(personData.birthPlace, 80),
    bio: clampString(personData.bio, 600),
    generation: clampedTargetGen,
    parentIds: targetParentIds.filter(Boolean).slice(0, 2),
    spouseId: targetSpouseId,
    avatarData: clampString(personData.avatarData, 40000),
    addedBy: user.uid,
    addedByName: safeUser,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return newId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `families/${familyId}/people/${newId}`);
  }
}

export async function deleteTreePerson(familyId: string, personId: string): Promise<void> {
  const path = `families/${familyId}/people/${personId}`;
  try {
    await deleteDoc(doc(db, 'families', familyId, 'people', personId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function claimTreeNode(familyId: string, personId: string, uid: string): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'families', familyId, 'people', personId), {
    linkedUserId: uid,
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'families', familyId, 'members', uid), {
    linkedNodeId: personId,
  });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `families/${familyId}/people/${personId}`);
  }
}

export async function createMemoryWithMedia(params: {
  familyId: string;
  user: User;
  kind: MemoryKind;
  title: string;
  body?: string;
  mood?: string;
  eraLabel?: string;
  aboutPerson?: TreePerson | null;
  media?: {
    mimeType: 'audio/webm' | 'audio/mp4' | 'audio/ogg' | 'image/jpeg' | 'image/webp';
    dataUrl: string;
    mediaType: 'audio' | 'image';
    audioDurationSec?: number;
  } | null;
}): Promise<string> {
  const { familyId, user, kind, title, body, mood, eraLabel, aboutPerson, media } = params;
  const memoryId = generateSafeId('mem');
  const mediaId = media ? generateSafeId('med') : '';
  const safeAuthor = clampString(user.displayName || user.email?.split('@')[0] || 'عضو خانواده', 80);

  const batch = writeBatch(db);

  if (media && mediaId) {
    batch.set(doc(db, 'families', familyId, 'media', mediaId), {
      id: mediaId,
      mimeType: media.mimeType,
      dataUrl: media.dataUrl,
      authorId: user.uid,
      createdAt: serverTimestamp(),
    });
    mediaCache.set(`${familyId}:${mediaId}`, media.dataUrl);
  }

  batch.set(doc(db, 'families', familyId, 'memories', memoryId), {
    id: memoryId,
    kind,
    title: clampString(title, 120),
    ...(body ? { body: clampString(body, 3000) } : {}),
    ...(mood ? { mood: clampString(mood, 40) } : {}),
    ...(eraLabel ? { eraLabel: clampString(eraLabel, 60) } : {}),
    ...(aboutPerson
      ? {
          aboutPersonId: aboutPerson.id,
          aboutPersonName: clampString(aboutPerson.fullName, 80),
        }
      : {}),
    ...(mediaId ? { mediaId } : {}),
    mediaType: media ? media.mediaType : 'none',
    ...(media?.mediaType === 'audio' && typeof media.audioDurationSec === 'number'
      ? { audioDurationSec: Math.min(300, Math.max(0, Math.round(media.audioDurationSec))) }
      : {}),
    authorId: user.uid,
    authorName: safeAuthor,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return memoryId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `families/${familyId}/memories/${memoryId}`);
  }
}

export async function fetchMemoryMedia(familyId: string, mediaId: string): Promise<string | null> {
  const cacheKey = `${familyId}:${mediaId}`;
  const cached = mediaCache.get(cacheKey);
  if (cached) return cached;

  const path = `families/${familyId}/media/${mediaId}`;
  try {
    const snap = await getDoc(doc(db, 'families', familyId, 'media', mediaId));
    if (!snap.exists()) return null;
    const dataUrl = snap.data().dataUrl as string;
    mediaCache.set(cacheKey, dataUrl);
    return dataUrl;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function deleteMemory(familyId: string, memoryId: string, mediaId?: string): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'families', familyId, 'memories', memoryId));
  if (mediaId) {
    batch.delete(doc(db, 'families', familyId, 'media', mediaId));
    mediaCache.delete(`${familyId}:${mediaId}`);
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `families/${familyId}/memories/${memoryId}`);
  }
}

export async function addMemoryComment(
  familyId: string,
  memoryId: string,
  text: string,
  user: User
): Promise<void> {
  const commentId = generateSafeId('cmt');
  const path = `families/${familyId}/memories/${memoryId}/comments/${commentId}`;
  const safeAuthor = clampString(user.displayName || user.email?.split('@')[0] || 'عضو خانواده', 80);

  try {
    await setDoc(doc(collection(db, 'families', familyId, 'memories', memoryId, 'comments'), commentId), {
      id: commentId,
      text: clampString(text, 500),
      authorId: user.uid,
      authorName: safeAuthor,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteMemoryComment(
  familyId: string,
  memoryId: string,
  commentId: string
): Promise<void> {
  const path = `families/${familyId}/memories/${memoryId}/comments/${commentId}`;
  try {
    await deleteDoc(doc(db, 'families', familyId, 'memories', memoryId, 'comments', commentId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
