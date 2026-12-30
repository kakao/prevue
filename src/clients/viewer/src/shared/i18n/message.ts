export type Message = string | { t: string; a?: { [key: string]: Message | number | boolean | null } };
