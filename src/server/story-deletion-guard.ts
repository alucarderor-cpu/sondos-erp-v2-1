export interface StoryFinishedGoodsLot {
  id: number;
  sourceStoryFileName: string;
}

export interface StoryFinishedGoodsMovement {
  lotId: number;
  sourceStoryRowId: number | null;
}

/**
 * Legacy finished-goods lots only carry the original filename. Keep those
 * protected, but do not let a newer lot linked to a different story row block
 * deletion of another upload that happens to share the same filename.
 */
export function hasLegacyFinishedGoodsLotForStoryFile(
  fileName: string,
  lots: StoryFinishedGoodsLot[],
  movements: StoryFinishedGoodsMovement[],
): boolean {
  const matchingLots = lots.filter((lot) => lot.sourceStoryFileName === fileName);
  return matchingLots.some((lot) =>
    !movements.some((movement) => movement.lotId === lot.id && movement.sourceStoryRowId != null),
  );
}
