import React, { useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  Camera,
  CheckCircle2,
  Edit3,
  Heart,
  Link2,
  Maximize2,
  Mic,
  Plus,
  Search,
  Trash2,
  UserPlus,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { FamilyMember, Memory, MemoryKind, TreePerson } from '../types';
import { getGenerationLabel } from '../utils/media';
import { getRelationLabels } from '../utils/kinship';
import { claimTreeNode, deleteTreePerson } from '../services/familyService';
import { PersonPreset } from './PersonEditorModal';

interface FamilyTreeCanvasProps {
  familyId: string;
  user: User;
  people: TreePerson[];
  memories: Memory[];
  members: FamilyMember[];
  isCreator: boolean;
  onOpenPersonModal: (preset: PersonPreset) => void;
  onOpenMemoryModal: (kind: MemoryKind, person?: TreePerson) => void;
  onInviteForPerson: (person: TreePerson) => void;
}

const CARD_W = 204;
const CARD_H = 90;
const SPOUSE_GAP = 28;
const UNIT_GAP = 42;
const ROW_STEP = 164;
const PAD_X = 72;
const PAD_Y = 56;

interface FamilyUnit {
  id: string;
  generation: number;
  members: TreePerson[];
  width: number;
  x: number;
  y: number;
}

interface PositionedNode {
  person: TreePerson;
  x: number;
  y: number;
}

interface SpouseBridge {
  key: string;
  x1: number;
  x2: number;
  y: number;
  cx: number;
  highlighted: boolean;
}

interface LineageBranch {
  key: string;
  d: string;
  junctionPoints: Array<{ x: number; y: number }>;
  highlighted: boolean;
}

function computeGenealogyLayout(people: TreePerson[], selectedId: string | null) {
  if (people.length === 0) {
    return {
      nodes: [] as PositionedNode[],
      spouseBridges: [] as SpouseBridge[],
      lineageBranches: [] as LineageBranch[],
      genBands: [] as Array<{ gen: number; label: string; y: number }>,
      width: 720,
      height: 460,
    };
  }

  const byId = new Map(people.map((p) => [p.id, p]));
  const gens = Array.from(new Set(people.map((p) => p.generation))).sort((a, b) => a - b);

  // Build couple/single units per generation
  const unitsByGen = new Map<number, FamilyUnit[]>();
  const unitOfPerson = new Map<string, FamilyUnit>();

  for (const gen of gens) {
    const genPeople = people
      .filter((p) => p.generation === gen)
      .sort((a, b) => a.fullName.localeCompare(b.fullName, 'fa'));
    const placed = new Set<string>();
    const rowUnits: FamilyUnit[] = [];

    for (const p of genPeople) {
      if (placed.has(p.id)) continue;
      placed.add(p.id);

      const spouse = p.spouseId ? byId.get(p.spouseId) : undefined;
      if (spouse && spouse.generation === gen && !placed.has(spouse.id)) {
        placed.add(spouse.id);
        const members = p.gender === 'male' ? [p, spouse] : [spouse, p];
        const unit: FamilyUnit = {
          id: `u_${members[0].id}`,
          generation: gen,
          members,
          width: CARD_W * 2 + SPOUSE_GAP,
          x: 0,
          y: 0,
        };
        rowUnits.push(unit);
        unitOfPerson.set(members[0].id, unit);
        unitOfPerson.set(members[1].id, unit);
      } else {
        const unit: FamilyUnit = {
          id: `u_${p.id}`,
          generation: gen,
          members: [p],
          width: CARD_W,
          x: 0,
          y: 0,
        };
        rowUnits.push(unit);
        unitOfPerson.set(p.id, unit);
      }
    }

    unitsByGen.set(gen, rowUnits);
  }

  // Initial top-down placement guided by parent centers
  const nodePos = new Map<string, { x: number; y: number }>();

  gens.forEach((gen, rowIndex) => {
    const units = unitsByGen.get(gen) || [];
    const y = PAD_Y + rowIndex * ROW_STEP;

    const desiredEntries = units.map((u, idx) => {
      const parentCenters: number[] = [];
      for (const m of u.members) {
        for (const pid of m.parentIds) {
          const pPos = nodePos.get(pid);
          if (pPos) parentCenters.push(pPos.x + CARD_W / 2);
        }
      }
      const desiredCenter =
        parentCenters.length > 0
          ? parentCenters.reduce((a, b) => a + b, 0) / parentCenters.length
          : idx * (CARD_W + UNIT_GAP) + u.width / 2;

      return { unit: u, desiredCenter, origIdx: idx };
    });

    if (rowIndex > 0) {
      desiredEntries.sort((a, b) => a.desiredCenter - b.desiredCenter || a.origIdx - b.origIdx);
    }

    let cursor = PAD_X;
    for (const entry of desiredEntries) {
      const targetLeft =
        rowIndex === 0
          ? cursor
          : Math.max(cursor, entry.desiredCenter - entry.unit.width / 2);
      entry.unit.x = targetLeft;
      entry.unit.y = y;
      cursor = targetLeft + entry.unit.width + UNIT_GAP;

      entry.unit.members.forEach((m, i) => {
        nodePos.set(m.id, {
          x: entry.unit.x + i * (CARD_W + SPOUSE_GAP),
          y,
        });
      });
    }
    unitsByGen.set(
      gen,
      desiredEntries.map((e) => e.unit)
    );
  });

  // Bottom-up barycenter centering so parent couples sit cleanly above their children
  for (let pass = 0; pass < 2; pass++) {
    for (let r = gens.length - 1; r >= 0; r--) {
      const gen = gens[r];
      const units = unitsByGen.get(gen) || [];
      for (let i = 0; i < units.length; i++) {
        const u = units[i];
        const memberIds = new Set(u.members.map((m) => m.id));
        const childPositions = people
          .filter((p) => p.parentIds.some((pid) => memberIds.has(pid)))
          .map((c) => nodePos.get(c.id))
          .filter((pos): pos is { x: number; y: number } => Boolean(pos));

        if (childPositions.length === 0) continue;

        const minChildX = Math.min(...childPositions.map((c) => c.x));
        const maxChildX = Math.max(...childPositions.map((c) => c.x + CARD_W));
        const childrenMid = (minChildX + maxChildX) / 2;
        const desiredLeft = childrenMid - u.width / 2;

        const minAllowed = i > 0 ? units[i - 1].x + units[i - 1].width + UNIT_GAP : PAD_X;
        const maxAllowed =
          i < units.length - 1 ? units[i + 1].x - u.width - UNIT_GAP : Infinity;

        const clamped = Math.max(minAllowed, Math.min(maxAllowed, desiredLeft));
        u.x = clamped;
        u.members.forEach((m, idx) => {
          nodePos.set(m.id, { x: u.x + idx * (CARD_W + SPOUSE_GAP), y: u.y });
        });
      }
    }
  }

  // Normalize min X to PAD_X
  const allX = Array.from(nodePos.values()).map((p) => p.x);
  const minX = allX.length > 0 ? Math.min(...allX) : PAD_X;
  const shiftX = PAD_X - minX;
  if (shiftX !== 0) {
    nodePos.forEach((pos) => {
      pos.x += shiftX;
    });
  }

  const maxX = Math.max(...Array.from(nodePos.values()).map((p) => p.x + CARD_W), 620);
  const maxY = Math.max(...Array.from(nodePos.values()).map((p) => p.y + CARD_H), 340);

  const nodes: PositionedNode[] = people.map((person) => {
    const pos = nodePos.get(person.id) || { x: PAD_X, y: PAD_Y };
    return { person, x: pos.x, y: pos.y };
  });

  // Spouse bridges
  const spouseBridges: SpouseBridge[] = [];
  const drawnSpouses = new Set<string>();
  for (const p of people) {
    if (!p.spouseId) continue;
    const key = [p.id, p.spouseId].sort().join('::');
    if (drawnSpouses.has(key)) continue;
    drawnSpouses.add(key);

    const posA = nodePos.get(p.id);
    const posB = nodePos.get(p.spouseId);
    if (!posA || !posB || Math.abs(posA.y - posB.y) > 20) continue;

    const left = posA.x < posB.x ? posA : posB;
    const right = posA.x < posB.x ? posB : posA;
    const x1 = left.x + CARD_W;
    const x2 = right.x;
    const y = left.y + CARD_H / 2;

    spouseBridges.push({
      key,
      x1,
      x2,
      y,
      cx: (x1 + x2) / 2,
      highlighted: selectedId === p.id || selectedId === p.spouseId,
    });
  }

  // Group children by parent pair for crisp orthogonal botanical branches
  const groups = new Map<string, { parentIds: string[]; children: TreePerson[] }>();
  for (const p of people) {
    const validParents = p.parentIds.filter((pid) => nodePos.has(pid));
    if (validParents.length === 0) continue;
    const key = [...validParents].sort().join('::');
    const existing = groups.get(key);
    if (existing) {
      existing.children.push(p);
    } else {
      groups.set(key, { parentIds: validParents, children: [p] });
    }
  }

  const lineageBranches: LineageBranch[] = [];
  groups.forEach((group, key) => {
    const pBoxes = group.parentIds.map((pid) => nodePos.get(pid)!);
    let anchorX: number;
    let anchorY: number;

    if (pBoxes.length === 2 && Math.abs(pBoxes[0].y - pBoxes[1].y) <= 20) {
      const left = pBoxes[0].x < pBoxes[1].x ? pBoxes[0] : pBoxes[1];
      const right = pBoxes[0].x < pBoxes[1].x ? pBoxes[1] : pBoxes[0];
      anchorX = (left.x + CARD_W + right.x) / 2;
      anchorY = left.y + CARD_H / 2;
    } else {
      anchorX = pBoxes[0].x + CARD_W / 2;
      anchorY = pBoxes[0].y + CARD_H;
    }

    const childAnchors = group.children
      .map((c) => {
        const pos = nodePos.get(c.id)!;
        return { id: c.id, x: pos.x + CARD_W / 2, y: pos.y };
      })
      .sort((a, b) => a.x - b.x);

    const minChildY = Math.min(...childAnchors.map((c) => c.y));
    const busY = Math.max(anchorY + 26, minChildY - 34);
    const radius = 10;

    const pathParts: string[] = [];
    const junctions: Array<{ x: number; y: number }> = [{ x: anchorX, y: anchorY }];

    if (childAnchors.length === 1) {
      const c = childAnchors[0];
      if (Math.abs(c.x - anchorX) < 3) {
        pathParts.push(`M ${anchorX} ${anchorY} L ${c.x} ${c.y}`);
      } else {
        const dir = c.x > anchorX ? 1 : -1;
        const r = Math.min(radius, Math.abs(c.x - anchorX) / 2);
        pathParts.push(
          `M ${anchorX} ${anchorY} L ${anchorX} ${busY - r} Q ${anchorX} ${busY} ${anchorX + dir * r} ${busY} L ${c.x - dir * r} ${busY} Q ${c.x} ${busY} ${c.x} ${busY + r} L ${c.x} ${c.y}`
        );
      }
    } else {
      const minCX = childAnchors[0].x;
      const maxCX = childAnchors[childAnchors.length - 1].x;
      const barLeft = Math.min(anchorX, minCX);
      const barRight = Math.max(anchorX, maxCX);

      pathParts.push(`M ${anchorX} ${anchorY} L ${anchorX} ${busY}`);
      pathParts.push(`M ${barLeft} ${busY} L ${barRight} ${busY}`);
      junctions.push({ x: anchorX, y: busY });

      for (const c of childAnchors) {
        pathParts.push(`M ${c.x} ${busY} L ${c.x} ${c.y}`);
        junctions.push({ x: c.x, y: busY });
      }
    }

    const highlighted =
      group.parentIds.includes(selectedId || '') ||
      group.children.some((c) => c.id === selectedId);

    lineageBranches.push({
      key,
      d: pathParts.join(' '),
      junctionPoints: junctions,
      highlighted,
    });
  });

  const genBands = gens.map((gen, idx) => ({
    gen,
    label: getGenerationLabel(gen),
    y: PAD_Y + idx * ROW_STEP,
  }));

  return {
    nodes,
    spouseBridges,
    lineageBranches,
    genBands,
    width: Math.max(maxX + PAD_X, 760),
    height: maxY + PAD_Y,
  };
}

export function FamilyTreeCanvas({
  familyId,
  user,
  people,
  memories,
  members,
  isCreator,
  onOpenPersonModal,
  onOpenMemoryModal,
  onInviteForPerson,
}: FamilyTreeCanvasProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [claiming, setClaiming] = useState(false);

  const dragStartRef = useRef<{ clientX: number; clientY: number; panX: number; panY: number } | null>(null);
  const didDragRef = useRef(false);

  const selectedPerson = useMemo(
    () =>
      people.find((p) => p.id === selectedId) ||
      people.find((p) => p.linkedUserId === user.uid) ||
      people[0] ||
      null,
    [people, selectedId, user.uid]
  );

  const memoryCountByPerson = useMemo(() => {
    const map = new Map<string, number>();
    for (const m of memories) {
      if (m.aboutPersonId) {
        map.set(m.aboutPersonId, (map.get(m.aboutPersonId) || 0) + 1);
      }
    }
    return map;
  }, [memories]);

  const layout = useMemo(
    () => computeGenealogyLayout(people, selectedPerson?.id || null),
    [people, selectedPerson?.id]
  );

  // Relationship labels are recomputed for every viewer: an invited spouse
  // sees «مادرشوهر/مادرزن» where the creator saw «مادر».
  const viewerNode = useMemo(
    () => people.find((p) => p.linkedUserId === user.uid) || null,
    [people, user.uid]
  );
  const relationLabels = useMemo(
    () => getRelationLabels(people, viewerNode?.id ?? null, user.uid),
    [people, viewerNode?.id, user.uid]
  );
  const labelFor = (person: TreePerson) =>
    relationLabels.get(person.id) || person.relationLabel || '';

  const matchingIds = useMemo(() => {
    const q = searchTerm.trim();
    if (!q) return null;
    return new Set(
      people
        .filter(
          (p) =>
            p.fullName.includes(q) ||
            (p.relationLabel && p.relationLabel.includes(q)) ||
            (relationLabels.get(p.id) && relationLabels.get(p.id)!.includes(q)) ||
            (p.birthPlace && p.birthPlace.includes(q))
        )
        .map((p) => p.id)
    );
  }, [people, searchTerm, relationLabels]);

  const currentUserLinkedNode = people.find((p) => p.linkedUserId === user.uid);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button, [data-no-pan="true"]')) return;
    setDragging(true);
    didDragRef.current = false;
    dragStartRef.current = {
      clientX: e.clientX,
      clientY: e.clientY,
      panX: pan.x,
      panY: pan.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging || !dragStartRef.current) return;
    const dx = e.clientX - dragStartRef.current.clientX;
    const dy = e.clientY - dragStartRef.current.clientY;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) didDragRef.current = true;
    setPan({
      x: dragStartRef.current.panX + dx,
      y: dragStartRef.current.panY + dy,
    });
  };

  const handlePointerUp = () => {
    setDragging(false);
    dragStartRef.current = null;
  };

  const resetViewport = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const handleClaimNode = async (person: TreePerson) => {
    setClaiming(true);
    try {
      await claimTreeNode(familyId, person.id, user.uid);
    } finally {
      setClaiming(false);
    }
  };

  const handleDeleteNode = async (person: TreePerson) => {
    await deleteTreePerson(familyId, person.id);
    if (selectedId === person.id) {
      setSelectedId(null);
    }
  };

  const selectedParents = selectedPerson
    ? people.filter((p) => selectedPerson.parentIds.includes(p.id))
    : [];
  const selectedSpouse = selectedPerson?.spouseId
    ? people.find((p) => p.id === selectedPerson.spouseId)
    : null;
  const selectedChildren = selectedPerson
    ? people.filter((p) => p.parentIds.includes(selectedPerson.id))
    : [];
  const selectedMemories = selectedPerson
    ? memories.filter((m) => m.aboutPersonId === selectedPerson.id)
    : [];
  const linkedMember = selectedPerson?.linkedUserId
    ? members.find((m) => m.uid === selectedPerson.linkedUserId)
    : null;

  const placeholderCount = people.filter((p) => p.isPlaceholder).length;

  return (
    <div className="space-y-6">
      {/* Workspace Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#E6E1D6]">
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() =>
              onOpenPersonModal({ mode: 'create', useRelationWizard: true })
            }
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#1F4E43] text-white text-sm font-medium hover:bg-[#173B33] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>افزودن عضو به شجره</span>
          </button>

          <div className="relative">
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="جستجوی نام یا نسبت..."
              className="pl-9 pr-3.5 py-2 rounded-xl border border-[#D6CEBE] bg-white text-sm w-56 focus:outline-none focus:border-[#1F4E43]"
            />
            <Search className="w-4 h-4 text-[#78716C] absolute left-3 top-2.5" />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <span className="text-xs text-[#78716C] tabular-nums ml-1">
            {people.length.toLocaleString('fa-IR')} جایگاه ({layout.genBands.length.toLocaleString('fa-IR')} نسل)
            {placeholderCount > 0 ? ` · ${placeholderCount.toLocaleString('fa-IR')} جایگاه خالی` : ''}
          </span>
          <div className="inline-flex items-center bg-white border border-[#E6E1D6] rounded-xl p-1 gap-1">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.55, Number((z - 0.1).toFixed(2))))}
              aria-label="کوچک‌نمایی"
              className="p-1.5 rounded-lg text-[#57534E] hover:bg-[#F5F2EB] cursor-pointer"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={resetViewport}
              className="px-2 text-xs font-medium text-[#44403C] tabular-nums cursor-pointer"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(1.35, Number((z + 0.1).toFixed(2))))}
              aria-label="بزرگ‌نمایی"
              className="p-1.5 rounded-lg text-[#57534E] hover:bg-[#F5F2EB] cursor-pointer"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={resetViewport}
              title="بازگشت به مرکز"
              aria-label="بازگشت به مرکز"
              className="p-1.5 rounded-lg text-[#57534E] hover:bg-[#F5F2EB] cursor-pointer"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Main Split: Interactive Tree Canvas + Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Interactive Pan/Zoom Genealogy Canvas */}
        <div
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={handlePointerUp}
          dir="ltr"
          className={`lg:col-span-8 relative overflow-auto rounded-2xl border border-[#DDD6C7] bg-[#F5F1E7] bg-[radial-gradient(#D9D0BE_1px,transparent_1px)] [background-size:22px_22px] min-h-[540px] max-h-[72vh] select-none ${
            dragging ? 'cursor-grabbing' : 'cursor-grab'
          }`}
        >
          {people.length === 0 ? (
            <div className="h-[520px] flex flex-col items-center justify-center text-center p-8 space-y-4" dir="rtl">
              <p className="font-editorial text-xl text-[#1C1917]">
                شجره‌نامه هنوز خالی است
              </p>
              <button
                type="button"
                onClick={() => onOpenPersonModal({ mode: 'create', useRelationWizard: true })}
                className="px-5 py-2.5 rounded-xl bg-[#1F4E43] text-white text-sm font-medium hover:bg-[#173B33] cursor-pointer"
              >
                ثبت اولین عضو
              </button>
            </div>
          ) : (
            <div
              style={{
                width: `${layout.width * zoom}px`,
                height: `${layout.height * zoom}px`,
                transform: `translate(${pan.x}px, ${pan.y}px)`,
              }}
              className="relative mx-auto transition-transform duration-75"
            >
              <div
                style={{
                  width: `${layout.width}px`,
                  height: `${layout.height}px`,
                  transform: `scale(${zoom})`,
                  transformOrigin: 'top left',
                }}
                className="relative"
              >
                {/* Generation Guide Lines */}
                {layout.genBands.map((band) => (
                  <div
                    key={band.gen}
                    style={{ top: `${band.y - 22}px` }}
                    className="absolute inset-x-4 flex items-center gap-3 pointer-events-none"
                  >
                    <div className="h-px flex-1 bg-[#E4DCCB]/80" />
                    <span
                      dir="rtl"
                      className="text-[11px] font-medium text-[#8C8270] bg-[#F5F1E7]/90 px-2"
                    >
                      {band.label}
                    </span>
                  </div>
                ))}

                {/* Botanical Genealogy SVG Connectors */}
                <svg
                  width={layout.width}
                  height={layout.height}
                  className="absolute inset-0 pointer-events-none"
                >
                  {/* Lineage Branches */}
                  {layout.lineageBranches.map((branch) => (
                    <g key={branch.key}>
                      <path
                        d={branch.d}
                        fill="none"
                        stroke={branch.highlighted ? '#1F4E43' : '#BFB39B'}
                        strokeWidth={branch.highlighted ? 2.4 : 1.6}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      {branch.junctionPoints.map((pt, idx) => (
                        <circle
                          key={idx}
                          cx={pt.x}
                          cy={pt.y}
                          r={branch.highlighted ? 3.5 : 2.5}
                          fill={branch.highlighted ? '#1F4E43' : '#9C8F77'}
                        />
                      ))}
                    </g>
                  ))}

                  {/* Spouse Marriage Bridges */}
                  {layout.spouseBridges.map((sp) => (
                    <g key={sp.key}>
                      <line
                        x1={sp.x1}
                        y1={sp.y - 2}
                        x2={sp.x2}
                        y2={sp.y - 2}
                        stroke={sp.highlighted ? '#1F4E43' : '#B89B72'}
                        strokeWidth={sp.highlighted ? 1.8 : 1.2}
                      />
                      <line
                        x1={sp.x1}
                        y1={sp.y + 2}
                        x2={sp.x2}
                        y2={sp.y + 2}
                        stroke={sp.highlighted ? '#1F4E43' : '#B89B72'}
                        strokeWidth={sp.highlighted ? 1.8 : 1.2}
                      />
                      <circle
                        cx={sp.cx}
                        cy={sp.y}
                        r={5}
                        fill="#FAF8F4"
                        stroke={sp.highlighted ? '#1F4E43' : '#B89B72'}
                        strokeWidth={1.6}
                      />
                    </g>
                  ))}
                </svg>

                {/* Positioned Person Cards */}
                {layout.nodes.map(({ person, x, y }) => {
                  const isSelected = selectedPerson?.id === person.id;
                  const isDimmed = matchingIds !== null && !matchingIds.has(person.id);
                  const memCount = memoryCountByPerson.get(person.id) || 0;
                  const isSelf = person.linkedUserId === user.uid;

                  if (person.isPlaceholder) {
                    return (
                      <button
                        key={person.id}
                        type="button"
                        dir="rtl"
                        data-no-pan="true"
                        style={{
                          left: `${x}px`,
                          top: `${y}px`,
                          width: `${CARD_W}px`,
                          height: `${CARD_H}px`,
                        }}
                        onClick={() => {
                          setSelectedId(person.id);
                          onOpenPersonModal({ mode: 'edit', person });
                        }}
                        className={`absolute rounded-2xl border-2 border-dashed px-3.5 py-2.5 text-right transition-all cursor-pointer flex items-center gap-3 ${
                          isSelected
                            ? 'border-[#1F4E43] bg-white shadow-sm'
                            : 'border-[#B8AE99] bg-[#FAF8F4]/90 hover:border-[#1F4E43] hover:bg-white'
                        } ${isDimmed ? 'opacity-30' : 'opacity-100'}`}
                      >
                        <div className="w-10 h-10 rounded-full border border-dashed border-[#A89E89] bg-[#EFEAE0] text-[#1F4E43] flex items-center justify-center shrink-0">
                          <Plus className="w-4 h-4" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-[#292524] truncate">
                            {labelFor(person) || person.relationLabel || person.fullName}
                          </p>
                          <p className="text-[11px] text-[#78716C] mt-0.5 truncate">
                            جایگاه خالی · کلیک برای تکمیل
                          </p>
                        </div>
                      </button>
                    );
                  }

                  return (
                    <div
                      key={person.id}
                      dir="rtl"
                      data-no-pan="true"
                      style={{
                        left: `${x}px`,
                        top: `${y}px`,
                        width: `${CARD_W}px`,
                        height: `${CARD_H}px`,
                      }}
                      className={`group absolute rounded-2xl bg-white text-right transition-all overflow-hidden border ${
                        isSelected
                          ? 'border-[#1F4E43] ring-2 ring-[#1F4E43]/20 shadow-md'
                          : 'border-[#DDD5C5] hover:border-[#A89E89] shadow-[0_2px_8px_rgba(28,25,23,0.04)]'
                      } ${isDimmed ? 'opacity-30' : 'opacity-100'}`}
                    >
                      {/* Quick Edit Icon on Card */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedId(person.id);
                          onOpenPersonModal({ mode: 'edit', person });
                        }}
                        title={`ویرایش نام و مشخصات ${person.fullName}`}
                        aria-label={`ویرایش ${person.fullName}`}
                        className={`absolute left-2 top-2.5 z-10 w-6 h-6 rounded-lg flex items-center justify-center transition-opacity cursor-pointer ${
                          isSelected
                            ? 'opacity-100 bg-[#EFEAE0] text-[#1F4E43] hover:bg-[#1F4E43] hover:text-white'
                            : 'opacity-0 group-hover:opacity-100 bg-[#FAF8F4] text-[#57534E] hover:bg-[#1F4E43] hover:text-white'
                        }`}
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => setSelectedId(person.id)}
                        onDoubleClick={() => {
                          setSelectedId(person.id);
                          onOpenPersonModal({ mode: 'edit', person });
                        }}
                        className="w-full h-full text-right cursor-pointer flex flex-col"
                      >
                        {/* Top Accent Hairline */}
                        <div
                          className={`h-1 w-full shrink-0 ${
                            isSelf
                              ? 'bg-amber-600'
                              : person.isLiving
                              ? 'bg-[#1F4E43]'
                              : 'bg-[#8C7F70]'
                          }`}
                        />

                        <div className="px-3.5 py-2.5 flex items-center gap-3 flex-1 w-full">
                          <div
                            className={`w-11 h-11 rounded-full shrink-0 overflow-hidden flex items-center justify-center text-sm font-bold border-2 ${
                              isSelf
                                ? 'bg-amber-50 border-amber-300 text-amber-900'
                                : person.isLiving
                                ? 'bg-[#EFEAE0] border-[#D6CEBE] text-[#1F4E43]'
                                : 'bg-[#ECEAE6] border-[#D6D3D1] text-[#57534E]'
                            }`}
                          >
                            {person.avatarData ? (
                              <img
                                src={person.avatarData}
                                alt={person.fullName}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <span className="font-editorial text-base">
                                {person.fullName.trim().slice(0, 1)}
                              </span>
                            )}
                          </div>

                          <div className="min-w-0 flex-1 pl-5">
                            <p className="text-sm font-bold text-[#1C1917] truncate">
                              {person.fullName}
                            </p>
                            <p className="text-[11px] text-[#57534E] truncate mt-0.5">
                              {[
                                isSelf ? 'شما' : labelFor(person),
                                person.birthYear ? `${person.birthYear}` : '',
                              ]
                                .filter(Boolean)
                                .join(' · ') || (person.gender === 'female' ? 'بانو' : 'آقا')}
                            </p>
                            {(memCount > 0 || !person.isLiving) && (
                              <p className="text-[10px] text-[#78716C] mt-0.5 truncate tabular-nums">
                                {[
                                  !person.isLiving ? 'یادش گرامی' : '',
                                  memCount > 0 ? `${memCount.toLocaleString('fa-IR')} یادگار` : '',
                                ]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </p>
                            )}
                          </div>
                        </div>
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Selected Person Inspector */}
        <aside className="lg:col-span-4 bg-white border border-[#E6E1D6] rounded-2xl p-6 space-y-5">
          {selectedPerson ? (
            <>
              <div className="flex items-start gap-4 pb-4 border-b border-[#F0ECE1]">
                <div
                  className={`w-14 h-14 rounded-2xl overflow-hidden flex items-center justify-center text-lg font-bold shrink-0 ${
                    selectedPerson.isPlaceholder
                      ? 'border-2 border-dashed border-[#B8AE99] bg-[#FAF8F4] text-[#1F4E43]'
                      : 'bg-[#EFEAE0] border border-[#D6CEBE] text-[#1F4E43]'
                  }`}
                >
                  {selectedPerson.isPlaceholder ? (
                    <Plus className="w-5 h-5" />
                  ) : selectedPerson.avatarData ? (
                    <img
                      src={selectedPerson.avatarData}
                      alt={selectedPerson.fullName}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    selectedPerson.fullName.trim().slice(0, 1)
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-editorial text-xl font-bold text-[#1C1917] truncate">
                      {selectedPerson.isPlaceholder
                        ? `جایگاه خالی · ${labelFor(selectedPerson) || selectedPerson.fullName}`
                        : selectedPerson.fullName}
                    </h3>
                    {!selectedPerson.isPlaceholder && (
                      <button
                        type="button"
                        onClick={() => onOpenPersonModal({ mode: 'edit', person: selectedPerson })}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#D6CEBE] bg-[#FAF8F4] text-[11px] font-medium text-[#1F4E43] hover:bg-[#EFEAE0] transition-colors shrink-0 whitespace-nowrap cursor-pointer"
                      >
                        <Edit3 className="w-3 h-3" />
                        <span>ویرایش نام</span>
                      </button>
                    )}
                  </div>
                  <p className="text-xs text-[#57534E] mt-1">
                    {[
                      labelFor(selectedPerson),
                      getGenerationLabel(selectedPerson.generation),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                  {!selectedPerson.isPlaceholder && (
                    <p className="text-xs text-[#78716C] mt-1 tabular-nums">
                      {[
                        selectedPerson.birthYear ? `تولد: ${selectedPerson.birthYear}` : '',
                        !selectedPerson.isLiving && selectedPerson.deathYear
                          ? `درگذشت: ${selectedPerson.deathYear}`
                          : '',
                        selectedPerson.birthPlace || '',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  )}
                </div>
              </div>

              {selectedPerson.isPlaceholder ? (
                <div className="space-y-3 bg-[#FAF8F4] rounded-xl p-4 border border-[#E6E1D6]">
                  <p className="text-xs text-[#44403C] leading-relaxed">
                    این جایگاه به‌طور خودکار به عنوان رابط بین نسل‌ها ساخته شده تا هرکدام از اعضای خانواده که اطلاعاتش را می‌داند، نام و مشخصاتش را تکمیل کند.
                  </p>
                  <button
                    type="button"
                    onClick={() => onOpenPersonModal({ mode: 'edit', person: selectedPerson })}
                    className="w-full py-2.5 px-4 rounded-xl bg-[#1F4E43] text-white text-xs font-semibold hover:bg-[#173B33] cursor-pointer"
                  >
                    تکمیل نام و مشخصات این جایگاه
                  </button>
                </div>
              ) : (
                <>
                  {selectedPerson.bio && (
                    <p className="text-sm text-[#44403C] leading-relaxed bg-[#FAF8F4] rounded-xl p-3.5 border border-[#EFEAE0]">
                      {selectedPerson.bio}
                    </p>
                  )}

                  {/* Primary Memory Recording Actions */}
                  <div className="space-y-2.5">
                    <p className="text-xs font-medium text-[#78716C]">
                      ثبت یادگار برای {selectedPerson.fullName}
                    </p>
                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => onOpenMemoryModal('voice', selectedPerson)}
                        className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-[#1F4E43] text-white text-xs font-semibold hover:bg-[#173B33] transition-colors cursor-pointer"
                      >
                        <Mic className="w-4 h-4 shrink-0" />
                        <span className="truncate">ضبط ویس از ایشان</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenMemoryModal('photo', selectedPerson)}
                        className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border border-[#D6CEBE] bg-[#FAF8F4] text-[#1C1917] text-xs font-medium hover:bg-[#EFEAE0] transition-colors cursor-pointer"
                      >
                        <Camera className="w-4 h-4 shrink-0" />
                        <span className="truncate">ثبت عکس و خاطره</span>
                      </button>
                    </div>
                  </div>
                </>
              )}

              {/* Build Lineage Around This Person */}
              <div className="space-y-2.5 pt-3 border-t border-[#F0ECE1]">
                <p className="text-xs font-medium text-[#78716C]">افزودن خویشاوند مستقیم</p>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      onOpenPersonModal({
                        mode: 'create',
                        useRelationWizard: false,
                        defaultGeneration: Math.min(6, selectedPerson.generation + 1),
                        defaultParentIds: selectedPerson.spouseId
                          ? [selectedPerson.id, selectedPerson.spouseId]
                          : [selectedPerson.id],
                      })
                    }
                    className="py-2 px-2 rounded-xl border border-[#E6E1D6] hover:border-[#1F4E43] text-xs font-medium text-[#292524] transition-colors cursor-pointer"
                  >
                    + فرزند
                  </button>
                  <button
                    type="button"
                    disabled={selectedPerson.parentIds.length >= 2}
                    onClick={() =>
                      onOpenPersonModal({
                        mode: 'create',
                        useRelationWizard: false,
                        defaultGeneration: Math.max(-6, selectedPerson.generation - 1),
                        childToAttachId: selectedPerson.id,
                      })
                    }
                    className="py-2 px-2 rounded-xl border border-[#E6E1D6] hover:border-[#1F4E43] disabled:opacity-40 text-xs font-medium text-[#292524] transition-colors cursor-pointer"
                  >
                    + والدین
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(selectedPerson.spouseId)}
                    onClick={() =>
                      onOpenPersonModal({
                        mode: 'create',
                        useRelationWizard: false,
                        defaultGeneration: selectedPerson.generation,
                        defaultSpouseId: selectedPerson.id,
                        defaultRelationLabel: 'همسر',
                      })
                    }
                    className="py-2 px-2 rounded-xl border border-[#E6E1D6] hover:border-[#1F4E43] disabled:opacity-40 text-xs font-medium text-[#292524] transition-colors cursor-pointer"
                  >
                    + همسر
                  </button>
                </div>
              </div>

              {/* Connections Summary */}
              {(selectedParents.length > 0 || selectedSpouse || selectedChildren.length > 0) && (
                <div className="space-y-2 pt-3 border-t border-[#F0ECE1] text-xs">
                  {selectedParents.length > 0 && (
                    <div className="flex items-start gap-2">
                      <span className="text-[#78716C] shrink-0">والدین:</span>
                      <div className="flex flex-wrap gap-x-2 gap-y-1">
                        {selectedParents.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => setSelectedId(p.id)}
                            className="text-[#1F4E43] hover:underline font-medium cursor-pointer"
                          >
                            {p.isPlaceholder ? `${p.relationLabel || p.fullName} (خالی)` : p.fullName}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  {selectedSpouse && (
                    <div className="flex items-center gap-2">
                      <span className="text-[#78716C]">همسر:</span>
                      <button
                        type="button"
                        onClick={() => setSelectedId(selectedSpouse.id)}
                        className="text-[#1F4E43] hover:underline font-medium inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Heart className="w-3 h-3" />
                        <span>{selectedSpouse.fullName}</span>
                      </button>
                    </div>
                  )}
                  {selectedChildren.length > 0 && (
                    <div className="flex items-start gap-2">
                      <span className="text-[#78716C] shrink-0">فرزندان:</span>
                      <div className="flex flex-wrap gap-x-2 gap-y-1">
                        {selectedChildren.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => setSelectedId(c.id)}
                            className="text-[#1F4E43] hover:underline font-medium cursor-pointer"
                          >
                            {c.isPlaceholder ? `${c.relationLabel || c.fullName} (خالی)` : c.fullName}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Invite / Claim / Edit / Delete */}
              <div className="pt-3 border-t border-[#F0ECE1] space-y-2">
                {!selectedPerson.isPlaceholder && selectedPerson.isLiving && !selectedPerson.linkedUserId && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => onInviteForPerson(selectedPerson)}
                      className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border border-[#D6CEBE] text-xs font-medium text-[#1C1917] hover:bg-[#FAF8F4] cursor-pointer"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>دعوت به این جایگاه</span>
                    </button>
                    {!currentUserLinkedNode && (
                      <button
                        type="button"
                        disabled={claiming}
                        onClick={() => handleClaimNode(selectedPerson)}
                        className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border border-[#D6CEBE] text-xs font-medium text-[#1F4E43] hover:bg-[#FAF8F4] cursor-pointer"
                      >
                        <Link2 className="w-3.5 h-3.5" />
                        <span>{claiming ? 'در حال اتصال...' : 'این من هستم'}</span>
                      </button>
                    )}
                  </div>
                )}

                {linkedMember && (
                  <p className="text-xs text-[#1F4E43] flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>متصل به حساب {linkedMember.displayName}</span>
                  </p>
                )}

                {selectedMemories.length > 0 && (
                  <p className="text-xs text-[#78716C] tabular-nums">
                    {selectedMemories.length.toLocaleString('fa-IR')} یادگار و ویس ثبت‌شده برای ایشان در بخش خاطرات موجود است.
                  </p>
                )}

                <div className="flex items-center justify-between pt-2">
                  <button
                    type="button"
                    onClick={() => onOpenPersonModal({ mode: 'edit', person: selectedPerson })}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#44403C] hover:text-[#1C1917] cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>
                      {selectedPerson.isPlaceholder ? 'تکمیل مشخصات' : 'ویرایش مشخصات'}
                    </span>
                  </button>

                  {(selectedPerson.addedBy === user.uid || isCreator) && (
                    <button
                      type="button"
                      onClick={() => handleDeleteNode(selectedPerson)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-red-700 hover:text-red-800 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>حذف</span>
                    </button>
                  )}
                </div>
              </div>
            </>
          ) : (
            <p className="text-sm text-[#78716C]">
              یک عضو را در شجره‌نامه انتخاب کنید تا جزئیات و دکمه‌های ثبت ویس و خاطره نمایش داده شود.
            </p>
          )}
        </aside>
      </div>
    </div>
  );
}
