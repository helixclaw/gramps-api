import { z } from "zod";

// Common enums and primitives
export const Gender = z.enum(["UNKNOWN", "MALE", "FEMALE", "OTHER"]);
export type Gender = z.infer<typeof Gender>;

// Name schema
export const Name = z.object({
  first_name: z.string(),
  surname: z.string(),
  suffix: z.string().nullable().optional(),
});
export type Name = z.infer<typeof Name>;

// Event reference schema (for birth/death in Person)
export const EventRef = z.object({
  event_handle: z.string().nullable().optional(),
  date: z.string().nullable().optional(),
  place_title: z.string().nullable().optional(),
});
export type EventRef = z.infer<typeof EventRef>;

// Family handles reference
export const FamilyHandles = z.object({
  as_child: z.array(z.string()),
  as_spouse: z.array(z.string()),
});
export type FamilyHandles = z.infer<typeof FamilyHandles>;

// Person schema
export const Person = z.object({
  handle: z.string(),
  gramps_id: z.string(),
  primary_name: Name,
  gender: Gender,
  birth: EventRef,
  death: EventRef,
  family_handles: FamilyHandles,
  tags: z.array(z.string()),
  private: z.boolean(),
});
export type Person = z.infer<typeof Person>;

// Family schema
export const Family = z.object({
  handle: z.string(),
  gramps_id: z.string(),
  father_handle: z.string().nullable().optional(),
  mother_handle: z.string().nullable().optional(),
  parent_handles: z.array(z.string()),
  child_handles: z.array(z.string()),
  marriage_event_handle: z.string().nullable().optional(),
  tags: z.array(z.string()),
  private: z.boolean(),
});
export type Family = z.infer<typeof Family>;

// Event schema
export const Event = z.object({
  handle: z.string(),
  gramps_id: z.string(),
  type: z.string(),
  date: z.string().nullable().optional(),
  place_handle: z.string().nullable().optional(),
  description: z.string().nullable().optional(),
  citation_handles: z.array(z.string()),
  note_handles: z.array(z.string()),
  tags: z.array(z.string()),
  private: z.boolean(),
});
export type Event = z.infer<typeof Event>;

// Place schema
export const Place = z.object({
  handle: z.string(),
  gramps_id: z.string(),
  title: z.string(),
  latitude: z.number().nullable().optional(),
  longitude: z.number().nullable().optional(),
  code: z.string().nullable().optional(),
  place_type: z.string().nullable().optional(),
  tags: z.array(z.string()),
  private: z.boolean(),
});
export type Place = z.infer<typeof Place>;

// Health status response
export const HealthStatus = z.object({
  status: z.enum(["ok", "degraded", "error"]),
  api_version: z.string().nullable().optional(),
  backend_version: z.string().nullable().optional(),
  tree_id: z.string().nullable().optional(),
  message: z.string(),
});
export type HealthStatus = z.infer<typeof HealthStatus>;

// Generation data for ancestry/descendant queries
export const Generation = z.object({
  generation_index: z.number(),
  person_handles: z.array(z.string()),
});
export type Generation = z.infer<typeof Generation>;