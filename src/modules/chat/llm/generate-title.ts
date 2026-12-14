import { generateText } from "ai";
import { titleCall } from "./calls";
import { getModel } from "@/lib/llm/provider";
import { cleanTitle } from "./title";

/** Short conversation title from the first user message, on the cheaper task model (C5). */
export async function generateTitle(
  taskModel: string,
  firstMessage: string,
  abortSignal?: AbortSignal,
): Promise<string> {
  const { text } = await generateText({ model: getModel(taskModel), ...titleCall(firstMessage), abortSignal });
  return cleanTitle(text);
}
