// 1. Copy model geometry without changing reviewer cells, classes or counts.
export function newCellposeDraft(field, proposalId, reviewer) {
  const source = field.cellpose;
  if (!source || source.imageSha256 !== field.sourceSha256) throw Error('La propuesta no coincide con la imagen');
  if (!reviewer?.trim()) throw Error('Indica el revisor de esta sesión');

  // Keep the original rings immutable, including their hole hierarchy.
  const proposal = source.proposals.find(p => p.id === proposalId);
  if (!proposal) throw Error('Propuesta no encontrada');
  return {proposalId, model: source.model, imageSha256: source.imageSha256, maskSha256: source.maskSha256, rings: structuredClone(proposal.rings), reviewer: reviewer.trim(), reviewed: false, classConfirmed: false, class: null, status: 'pending', notes: '', createdAt: new Date().toISOString()};
}

// 2. Vertex edits affect only the separate draft and always remain pending.
export function editCellposeVertex(draft, ring, vertex, point, width, height) {
  if (!point.every(Number.isFinite) || point[0] < 0 || point[1] < 0 || point[0] >= width || point[1] >= height) throw Error('Vértice fuera de la imagen');

  // Retain original topology; complex masks remain drafts rather than training labels.
  draft.rings[ring].points[vertex] = [...point];
  draft.reviewed = false;
  draft.classConfirmed = false;
  draft.status = 'pending';
  draft.updatedAt = new Date().toISOString();
}
