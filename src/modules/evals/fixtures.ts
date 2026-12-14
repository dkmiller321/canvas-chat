import type { Scene, SceneElement } from "@/modules/diagrams/scene";

/** Starting states for the suite's cases. Written for the suite: nothing here comes from a user. */

export const OFFICE_MOVE = `# Office Move Plan

This plan covers the move of the Leeds office to the new building on March 14.

## Goals

- Move all 24 desks in one weekend
- Keep the phones working throughout

## Timeline

| Step | Date |
| --- | --- |
| Pack shared areas | March 12 |
| Move day | March 14 |
| Unpack and test | March 15 |

## Budget

The removal company has quoted £4,200.
Parking permits add £150.

## Risks

- Lift out of service on move day
- Late delivery of the new desks
`;

/** Typographic quotes and dashes: a model that retypes them as plain ones misquotes its find text. */
export const LAUNCH_NOTES = `# Launch Notes

## Status

The beta opened on Tuesday — two days late.

> “We need the draft by Friday — no later,” said Priya.

## Next steps

- Collect feedback from the first 50 users
- Fix the sign-up bug
`;

export const FIB_SCRIPT = `def fib(n):
    a, b = 0, 1
    for _ in range(n):
        a, b = b, a + b
    return a


print(fib(10))
`;

export const TONE_PARAGRAPH =
  "Our customers write to us when something has gone wrong, and they are often worried or annoyed by the time they reach us, so every reply should begin by acknowledging the problem in plain words before it offers any kind of fix or explanation.";
export const RESPONSE_PARAGRAPH =
  "Reply to every ticket within one working day. Urgent tickets, such as outages or billing errors, are answered within two hours. If a fix will take longer, tell the customers when to expect the next update.";
export const ESCALATION_PARAGRAPH =
  "Hand a ticket to the on-call engineer when customers cannot log in, when data is missing, or when the same fault is reported three times.";

export const SUPPORT_HANDBOOK = `# Support Handbook

## Tone

${TONE_PARAGRAPH}

## Response times

${RESPONSE_PARAGRAPH}

## Escalation

${ESCALATION_PARAGRAPH}
`;

export const SLUGIFY_FUNCTION = `def slugify(title):
    text = title.lower().strip()
    text = re.sub(r"[^a-z0-9]+", "-", text)
    return text.strip("-")`;

export const TEXT_UTILS = `import re


${SLUGIFY_FUNCTION}


def word_count(text):
    return len(text.split())
`;

export const COFFEE_GUIDE = `# Pour-Over Coffee

Pour-over is a simple way to brew a clean, bright cup at home. It takes about four minutes and needs very little equipment.

## Equipment

You need a dripper, a paper filter, a kettle and a scale. A gooseneck kettle makes it easier to pour slowly, but any kettle will work if you are careful.

## Steps

Rinse the filter with hot water, then add 15 grams of medium-ground coffee. Pour 50 grams of water and wait 30 seconds for the coffee to bloom. Pour the remaining 200 grams in slow circles, and let it drain completely before serving.

## Troubleshooting

If the coffee tastes bitter, grind coarser or pour faster. If it tastes sour or weak, grind finer or use hotter water.
`;

/** Spelling and grammar slips for the "Fix grammar" quick action. */
export const SYNC_NOTES = `# Team Sync Notes

## Decisions

We decided to recieve the new laptops in June. Their is no budget for monitors this quarter, so the team have agree to wait.

## Action items

- Maria will sent the order form on monday.
- Tom dont need to attend next weeks meeting.
`;

// Ids as Excalidraw writes them: opaque, so a model has to read them from the element list.
export const USER_BOX = "Qm3xT7pLr9aVd2KcW5nB";
export const LOGIN_BOX = "hY8sE1zGf4JuN6oXb0Rt";
export const DASHBOARD_BOX = "c7MwA2kPq5ZiL9vDe3Hs";
const TO_LOGIN = "Vb4nK8dS1wQe6TzYu0Jx";
const TO_DASHBOARD = "pF2gH9mC5rLa7XoNi3Ek";

function box(id: string, label: string, x: number, arrows: string[]): SceneElement[] {
  const textId = `${id.slice(0, 16)}Text`;
  return [
    {
      id,
      type: "rectangle",
      x,
      y: 0,
      width: 160,
      height: 70,
      strokeColor: "#1e1e1e",
      backgroundColor: "transparent",
      fillStyle: "solid",
      strokeWidth: 2,
      strokeStyle: "solid",
      boundElements: [{ id: textId, type: "text" }, ...arrows.map((a) => ({ id: a, type: "arrow" as const }))],
    },
    {
      id: textId,
      type: "text",
      x: x + 40,
      y: 22,
      width: 80,
      height: 25,
      text: label,
      originalText: label,
      containerId: id,
      strokeColor: "#1e1e1e",
    },
  ];
}

function arrow(id: string, from: string, to: string, x: number): SceneElement {
  return {
    id,
    type: "arrow",
    x,
    y: 35,
    width: 100,
    height: 0,
    points: [
      [0, 0],
      [100, 0],
    ],
    strokeColor: "#1e1e1e",
    startBinding: { elementId: from, focus: 0, gap: 8 },
    endBinding: { elementId: to, focus: 0, gap: 8 },
  };
}

/** User → Login → Dashboard, as the editor would have saved it. */
export const LOGIN_FLOW: Scene = {
  type: "excalidraw",
  version: 2,
  elements: [
    ...box(USER_BOX, "User", 0, [TO_LOGIN]),
    ...box(LOGIN_BOX, "Login", 260, [TO_LOGIN, TO_DASHBOARD]),
    ...box(DASHBOARD_BOX, "Dashboard", 520, [TO_DASHBOARD]),
    arrow(TO_LOGIN, USER_BOX, LOGIN_BOX, 160),
    arrow(TO_DASHBOARD, LOGIN_BOX, DASHBOARD_BOX, 420),
  ],
};
