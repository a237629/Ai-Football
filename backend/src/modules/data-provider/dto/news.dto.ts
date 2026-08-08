export type NewsDTO = {
  matchId: string;
  type: "INJURY" | "LINEUP" | "NEWS";
  title: string;
  content: string;
  importance: number;
};
