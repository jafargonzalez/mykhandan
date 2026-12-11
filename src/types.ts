import { Timestamp } from 'firebase/firestore';

export type MemberRole = 'creator' | 'editor';
export type Gender = 'female' | 'male';
export type MemoryKind = 'voice' | 'photo' | 'story' | 'daily';
export type MediaType = 'none' | 'audio' | 'image';

export interface UserProfile {
  uid: string;
  displayName: string;
  photoUrl?: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface UserMembership {
  familyId: string;
  familyName: string;
  role: MemberRole;
  joinedAt: Timestamp;
}

export interface Family {
  id: string;
  name: string;
  motto?: string;
  originCity?: string;
  creatorId: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface FamilyMember {
  uid: string;
  displayName: string;
  role: MemberRole;
  linkedNodeId?: string;
  inviteCodeUsed?: string;
  joinedAt: Timestamp;
}

export interface Invite {
  code: string;
  familyId: string;
  familyName: string;
  targetNodeId?: string;
  targetNodeName?: string;
  createdBy: string;
  createdByName: string;
  active: boolean;
  createdAt: Timestamp;
}

export interface TreePerson {
  id: string;
  fullName: string;
  relationLabel?: string;
  gender: Gender;
  birthYear?: string;
  deathYear?: string;
  isLiving: boolean;
  birthPlace?: string;
  bio?: string;
  generation: number;
  parentIds: string[];
  spouseId?: string;
  linkedUserId?: string;
  isPlaceholder?: boolean;
  avatarData?: string;
  addedBy: string;
  addedByName: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface Memory {
  id: string;
  kind: MemoryKind;
  title: string;
  body?: string;
  mood?: string;
  eraLabel?: string;
  aboutPersonId?: string;
  aboutPersonName?: string;
  mediaId?: string;
  mediaType: MediaType;
  audioDurationSec?: number;
  authorId: string;
  authorName: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface MemoryMedia {
  id: string;
  mimeType: 'audio/webm' | 'audio/mp4' | 'audio/ogg' | 'image/jpeg' | 'image/webp';
  dataUrl: string;
  authorId: string;
  createdAt: Timestamp;
}

export interface MemoryComment {
  id: string;
  text: string;
  authorId: string;
  authorName: string;
  createdAt: Timestamp;
}
