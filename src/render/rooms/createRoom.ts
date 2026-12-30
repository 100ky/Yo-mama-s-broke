import type { Track, TrackDefinition } from '../../sim/track';
import {
  AQUARIUM_TRACK,
  ATTIC_TRACK,
  LIVING_ROOM_TRACK,
  SNACK_TRACK,
} from '../../sim/tracks';
import { Attic } from './Attic';
import { ChildrensRoom } from './ChildrensRoom';
import { Kitchen } from './Kitchen';
import { LivingRoom } from './LivingRoom';
import type { Room } from './Room';

const ROOMS = new Map<string, new (track: Track) => Room>([
  [LIVING_ROOM_TRACK.id, LivingRoom],
  [SNACK_TRACK.id, Kitchen],
  [AQUARIUM_TRACK.id, ChildrensRoom],
  [ATTIC_TRACK.id, Attic],
]);

export function createRoom(definition: TrackDefinition, track: Track): Room {
  const RoomOfTrack = ROOMS.get(definition.id);
  if (!RoomOfTrack) throw new Error(`Track "${track.name}" has no room`);
  return new RoomOfTrack(track);
}
