import { playClosed } from '../shared/balance';
import type { NotificationPayload } from '../shared/notifications';
import { toiletWindow } from '../shared/toilet';

type TurnGame = Extract<NotificationPayload, { kind: 'turn' }>['game'];

/** A retry can arrive a whole lap later, when the same person is up again.
 * Check the assignment that produced the notice, the recipient and the switch
 * in a single read. Do not revive a pending notice after an off/on cycle. */
export async function isCurrentTurn(db: D1Database, userId: string, game: TurnGame, reference: string, now: Date): Promise<boolean> {
  const switchId = game === 'bingo-lead' ? 'bingo' : game;
  const matches = async (assignment: string, ...values: (string | number)[]) =>
    !!await db.prepare(`SELECT 1 FROM notifications n JOIN users u ON u.id = n.user_id
      WHERE n.reference = ? AND n.audience = 'user' AND n.user_id = ? AND u.active = 1 AND u.role = 'player'
        AND n.payload_json->>'kind' = 'turn' AND n.payload_json->>'game' = ? AND n.created_at <= ?
        AND NOT EXISTS (SELECT 1 FROM game_switches WHERE game_id = ? AND (enabled = 0 OR updated_at > n.created_at))
        AND EXISTS (${assignment})`)
      .bind(reference, userId, game, now.toISOString(), switchId, ...values).first();

  switch (game) {
    case 'yacht':
      // The receipt names the version *before* the scoring write. Even the
      // first roll or a proxy taking over makes this invitation obsolete.
      return !playClosed(now.getTime()) && matches(`SELECT 1 FROM yacht_state s
        WHERE s.id = 1 AND s.game_json->>'status' = 'playing'
          AND s.game_json->>'turnId' = n.user_id AND s.game_json->>'controllerId' = n.user_id
          AND n.reference = 'notification:yacht:turn:' || (s.game_json->>'id') || ':' || (s.version - 1)`);
    case 'toilet': {
      // Unfinished rounds remain 'playing' in storage after their half-day.
      const window = toiletWindow(now.getTime());
      return !!window && matches(`SELECT 1 FROM toilet_rounds r
        WHERE r.id = ? AND r.status = 'playing' AND json_extract(r.order_json, '$[' || r.turn || ']') = n.user_id
          AND n.reference = 'notification:toilet:turn:' || r.id || ':' || r.push_count`, window.id);
    }
    case 'bingo':
      // A call increments the public word count. Items and skips can pass
      // the turn without a new word, so those receipts use the prior version.
      return !playClosed(now.getTime()) && matches(`SELECT 1 FROM bingo_state s JOIN bingo_games g ON g.id = s.game_id
        JOIN bingo_boards b ON b.game_id = g.id AND b.user_id = g.turn_id
        WHERE s.id = 1 AND g.status = 'playing' AND g.turn_id = n.user_id AND b.rank IS NULL
          AND g.turn_started_at = n.created_at AND n.reference IN (
            'notification:bingo:turn:' || g.id || ':' || COALESCE(json_array_length(g.calls_json, '$.calls'), json_array_length(g.calls_json)),
            'notification:bingo:skip:' || g.id || ':' || (s.version - 1),
            'notification:bingo:item:' || g.id || ':' || (s.version - 1))`);
    case 'bingo-lead':
      return matches(`SELECT 1 FROM bingo_state s JOIN bingo_games g ON g.id = s.game_id
        WHERE s.id = 1 AND g.status IN ('ended', 'cancelled') AND s.leader_id = n.user_id AND s.waiting_since = n.created_at
          AND (s.ai_claim IS NULL OR s.ai_claim_until <= ?)
          AND n.reference IN ('notification:bingo:lead:' || g.id, 'notification:bingo:lead:' || (s.version - 1))`, now.getTime());
    case 'catchmind':
      // Only accepted requests get a receipt. Use receipt order to
      // distinguish successive skips at the same instant in the same round.
      return matches(`SELECT 1 FROM catchmind_turn t JOIN catchmind_rounds r ON r.id = t.round_id
        JOIN catchmind_requests q ON q.result_round_id = r.id
        WHERE t.id = 1 AND t.drawer_id = n.user_id AND r.status = 'ended'
          AND q.rowid = (SELECT MAX(rowid) FROM catchmind_requests)
          AND n.reference = 'notification:catchmind:turn:' || q.id`);
  }
}
