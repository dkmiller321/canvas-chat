/**
 * Which of the page's answers is shown (W12, W15). Two kinds of question cross: the
 * strip's, every few seconds, which the server answers from what it keeps; and a read
 * the owner asked for (Refresh, or the board again after a change made on the page),
 * which can take as long as GitHub does. The rules:
 *
 * - While a read the owner asked for is under way, the strip's answer moves the strip and
 *   nothing else. The board it carries is from before the read.
 * - A strip's answer that was asked for before such a read ended is dropped once the read
 *   has ended: what the read brought is newer.
 * - Of two reads the owner asked for, the one asked for last is the one shown, even when
 *   the earlier one answers later.
 */
export type ReadsLedger = {
  /** A read the owner asked for starts. `end()` is called once with its answer in hand, and says whether to show it. */
  start(): { end(): boolean };
  /** The strip asks. `answer()` is called once with the answer in hand, and says what it may change. */
  poll(): { answer(): "board" | "strip" | "nothing" };
};

export function readsLedger(): ReadsLedger {
  let asked = 0;
  let underWay = 0;
  let ended = 0;
  return {
    start() {
      asked += 1;
      underWay += 1;
      const mine = asked;
      return {
        end() {
          underWay -= 1;
          ended += 1;
          return mine === asked;
        },
      };
    },
    poll() {
      const before = ended;
      return {
        answer() {
          if (ended !== before) return "nothing";
          return underWay > 0 ? "strip" : "board";
        },
      };
    },
  };
}
