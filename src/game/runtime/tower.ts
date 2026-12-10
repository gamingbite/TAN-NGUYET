import type { EnemyDefinition, RectDefinition } from '../model/types';
import type { Point } from './navigation';

// Authored V03-04 combat rooms. The connecting corridors remain traversable,
// but ordinary tower enemies never pursue or shoot into another room.
export const TOWER_ROOMS = {
  vestibule: { x: 32, y: 400, width: 240, height: 192 },
  middle: { x: 352, y: 288, width: 224, height: 272 },
  arena: { x: 640, y: 48, width: 288, height: 304 },
} as const satisfies Record<string, RectDefinition>;

export function towerRoomContains(room: RectDefinition, point: Point): boolean {
  return point.x >= room.x && point.x <= room.x + room.width
    && point.y >= room.y && point.y <= room.y + room.height;
}

/** The authored home chooses the room, never the current moving actor. */
export function towerEnemyRoom(definition: EnemyDefinition): RectDefinition | null {
  return Object.values(TOWER_ROOMS).find(room => towerRoomContains(room, definition)) ?? null;
}

/** Stop locked dashes and projectiles at an open doorway as well as a wall. */
export function towerRoomBoundaries(room: RectDefinition, width: number, height: number): RectDefinition[] {
  return [
    { x: 0, y: 0, width, height: room.y },
    { x: 0, y: room.y + room.height, width, height: height - room.y - room.height },
    { x: 0, y: room.y, width: room.x, height: room.height },
    { x: room.x + room.width, y: room.y, width: width - room.x - room.width, height: room.height },
  ].filter(rect => rect.width > 0 && rect.height > 0);
}
