import type { Response } from "express";

export function respondToJsonParserError(error: unknown, res: Response, invalidBodyMessage?: string) {
  if (!(error instanceof Error) || !("type" in error)) return false;

  switch (error.type) {
    case "entity.parse.failed":
      res.status(400).json({ error: invalidBodyMessage ?? "Request body must be valid JSON." });
      return true;
    case "entity.too.large":
      res.status(400).json({ error: invalidBodyMessage ?? "Request body is too large." });
      return true;
    case "charset.unsupported":
    case "encoding.unsupported":
      res.status(415).json({ error: "Unsupported JSON charset or encoding." });
      return true;
    default:
      return false;
  }
}
