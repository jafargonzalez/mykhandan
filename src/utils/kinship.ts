/**
 * Persian kinship labels computed per-viewer.
 *
 * A stored TreePerson.relationLabel (e.g. «همسر», «مادر») describes the node
 * from the point of view of whoever created it. Once another member joins,
 * every node must be relabelled relative to the *viewer*: a woman who married
 * into the family sees her husband's mother as «مادرشوهر», not «مادر».
 *
 * The labels are derived from the graph (parentIds / spouseId / gender) and
 * fall back to the stored label whenever the relation cannot be derived.
 */
import { TreePerson } from '../types';

type Step = 'parent' | 'child' | 'mother' | 'father' | 'spouse' | 'sibling';

export function getRelationLabels(
  people: TreePerson[],
  rootId: string | null,
  viewerUid?: string | null
): Map<string, string> {
  const labels = new Map<string, string>();
  if (!rootId) return labels;

  const byId = new Map<string, TreePerson>();
  for (const p of people) byId.set(p.id, p);
  if (!byId.has(rootId)) return labels;

  const childrenOf = new Map<string, string[]>();
  for (const p of people) {
    for (const pid of p.parentIds) {
      if (!byId.has(pid)) continue;
      const list = childrenOf.get(pid) ?? [];
      list.push(p.id);
      childrenOf.set(pid, list);
    }
  }

  const siblingIds = (id: string): string[] => {
    const p = byId.get(id);
    if (!p) return [];
    const out: string[] = [];
    for (const pid of p.parentIds) {
      for (const c of childrenOf.get(pid) ?? []) {
        if (c !== id) out.push(c);
      }
    }
    return out;
  };

  const stepNext = (step: Step, id: string): string[] => {
    const p = byId.get(id);
    if (!p) return [];
    switch (step) {
      case 'parent':
        return p.parentIds.filter((x) => byId.has(x));
      case 'child':
        return childrenOf.get(id) ?? [];
      case 'mother':
        return p.parentIds.filter((x) => byId.get(x)?.gender === 'female');
      case 'father':
        return p.parentIds.filter((x) => byId.get(x)?.gender === 'male');
      case 'spouse':
        return p.spouseId && byId.has(p.spouseId) ? [p.spouseId] : [];
      case 'sibling':
        return siblingIds(id);
    }
  };

  const reach = (start: string, steps: Step[]): Set<string> => {
    let cur = new Set<string>([start]);
    for (const s of steps) {
      const next = new Set<string>();
      for (const id of cur) for (const n of stepNext(s, id)) next.add(n);
      cur = next;
      if (cur.size === 0) break;
    }
    return cur;
  };

  // Root is the viewer's own node when they are linked to one.
  const rootNode = byId.get(rootId)!;
  const viewerNode =
    (viewerUid && people.find((p) => p.linkedUserId === viewerUid)) || rootNode;
  const myGender = viewerNode.gender;

  const mother = reach(rootId, ['mother']);
  const father = reach(rootId, ['father']);
  const parents = new Set([...mother, ...father]);
  const children = reach(rootId, ['child']);
  const spouse = reach(rootId, ['spouse']);
  const siblings = new Set([...reach(rootId, ['parent', 'child'])].filter((x) => x !== rootId));

  const maternalGM = reach(rootId, ['mother', 'mother']);
  const maternalGF = reach(rootId, ['mother', 'father']);
  const paternalGM = reach(rootId, ['father', 'mother']);
  const paternalGF = reach(rootId, ['father', 'father']);

  const grandchildren = new Set(
    [...reach(rootId, ['child', 'child'])].filter(
      (x) => x !== rootId && !children.has(x) && !spouse.has(x)
    )
  );

  const excludeDirect = (set: Set<string>) =>
    new Set(
      [...set].filter((x) => x !== rootId && !parents.has(x) && !siblings.has(x) && !children.has(x))
    );

  const maternalAuntsUncles = excludeDirect(reach(rootId, ['mother', 'parent', 'child']));
  const paternalAuntsUncles = excludeDirect(reach(rootId, ['father', 'parent', 'child']));

  const nephewsNieces = excludeDirect(reach(rootId, ['parent', 'child', 'child']));
  const cousins = excludeDirect(
    new Set([...reach(rootId, ['parent', 'parent', 'child', 'child'])])
  );
  for (const a of [...maternalAuntsUncles, ...paternalAuntsUncles]) cousins.delete(a);

  // In-law / step relations (the viewer's own perspective matters most here).
  const motherInLaw = new Set(
    [...reach(rootId, ['spouse', 'mother'])].filter(
      (x) => x !== rootId && !spouse.has(x) && !parents.has(x)
    )
  );
  const fatherInLaw = new Set(
    [...reach(rootId, ['spouse', 'father'])].filter(
      (x) => x !== rootId && !spouse.has(x) && !parents.has(x)
    )
  );
  const childInLaw = new Set(
    [...reach(rootId, ['child', 'spouse'])].filter(
      (x) => x !== rootId && !children.has(x) && !spouse.has(x)
    )
  );
  const spouseSiblings = new Set(
    [...reach(rootId, ['spouse', 'parent', 'child'])].filter(
      (x) => x !== rootId && !spouse.has(x) && !parents.has(x)
    )
  );
  const siblingSpouses = new Set(
    [...reach(rootId, ['sibling', 'spouse'])].filter((x) => x !== rootId && !siblings.has(x))
  );
  const stepChild = new Set(
    [...reach(rootId, ['spouse', 'child'])].filter((x) => x !== rootId && !children.has(x))
  );
  const motherSpouse = new Set(
    [...reach(rootId, ['mother', 'spouse'])].filter(
      (x) => x !== rootId && !parents.has(x) && !siblings.has(x) && !children.has(x)
    )
  );
  const fatherSpouse = new Set(
    [...reach(rootId, ['father', 'spouse'])].filter(
      (x) => x !== rootId && !parents.has(x) && !siblings.has(x) && !children.has(x)
    )
  );

  const greatGrandparent = new Set([
    ...reach(rootId, ['mother', 'mother', 'parent']),
    ...reach(rootId, ['father', 'father', 'parent']),
  ]);
  const greatGrandchild = new Set([...reach(rootId, ['child', 'child', 'child'])]);

  for (const p of people) {
    if (p.id === rootId || (viewerUid && p.linkedUserId === viewerUid)) {
      labels.set(p.id, 'شما');
      continue;
    }
    const female = p.gender === 'female';

    let label = '';
    if (p.id === rootId) label = 'شما';
    else if (mother.has(p.id)) label = 'مادر';
    else if (father.has(p.id)) label = 'پدر';
    else if (spouse.has(p.id)) label = female ? 'همسر' : 'همسر';
    else if (children.has(p.id)) label = female ? 'دختر' : 'پسر';
    else if (paternalGF.has(p.id)) label = female ? 'مادربزرگ پدری' : 'پدربزرگ پدری';
    else if (paternalGM.has(p.id)) label = female ? 'مادربزرگ پدری' : 'پدربزرگ پدری';
    else if (maternalGF.has(p.id)) label = female ? 'مادربزرگ مادری' : 'پدربزرگ مادری';
    else if (maternalGM.has(p.id)) label = female ? 'مادربزرگ مادری' : 'پدربزرگ مادری';
    else if (grandchildren.has(p.id)) label = female ? 'نوه (دختر)' : 'نوه (پسر)';
    else if (siblings.has(p.id)) label = female ? 'خواهر' : 'برادر';
    else if (paternalAuntsUncles.has(p.id)) label = female ? 'عمه' : 'عمو';
    else if (maternalAuntsUncles.has(p.id)) label = female ? 'خاله' : 'دایی';
    else if (nephewsNieces.has(p.id)) label = female ? 'خواهرزاده/برادرزاده (دختر)' : 'خواهرزاده/برادرزاده (پسر)';
    else if (cousins.has(p.id)) label = female ? 'دخترخاله/پسرعمه و مانند آن' : 'پسرعمو/دخترخاله و مانند آن';
    // In-law and step relations, named from the viewer's own side.
    else if (motherInLaw.has(p.id)) label = myGender === 'male' ? 'مادرزن' : 'مادرشوهر';
    else if (fatherInLaw.has(p.id)) label = myGender === 'male' ? 'پدرزن' : 'پدرشوهر';
    else if (childInLaw.has(p.id)) label = female ? 'عروس' : 'داماد';
    else if (spouseSiblings.has(p.id) || siblingSpouses.has(p.id))
      label = female ? 'خواهر/برادر همسر' : 'برادر/خواهر همسر';
    else if (stepChild.has(p.id)) label = female ? 'فرزند نامی (دختر)' : 'فرزند نامی (پسر)';
    else if (motherSpouse.has(p.id)) label = female ? 'نامادر' : 'ناپدری';
    else if (fatherSpouse.has(p.id)) label = female ? 'نامادر' : 'ناپدری';
    else if (greatGrandparent.has(p.id)) label = 'جد بزرگ';
    else if (greatGrandchild.has(p.id)) label = 'نتیجه';

    labels.set(p.id, label || p.relationLabel || '');
  }

  return labels;
}
