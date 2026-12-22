import { roleCreate } from "@pos-kasir/shared";

/** Role form validator: the shared `POST /roles` body (name 1..64 trimmed, permissions from the fixed list). */
export const roleFormSchema = roleCreate;
