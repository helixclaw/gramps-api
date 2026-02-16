import { z } from "zod";
import { Person, Family, Event, Place, HealthStatus, Generation, Name, EventRef, Gender } from "./models.js";

// Common patterns
const HandleOrGrampsId = z.object({
  handle: z.string().optional().nullable(),
  gramps_id: z.string().optional().nullable(),
}).refine(
  data => (data.handle && !data.gramps_id) || (!data.handle && data.gramps_id),
  "Exactly one of handle or gramps_id must be provided"
);

const PaginationParams = z.object({
  limit: z.number().positive().optional().nullable(),
  offset: z.number().min(0).optional().nullable(),
});

// Health & Metadata tools
export const HealthInput = z.object({});
export const HealthOutput = z.object({
  status: HealthStatus,
});

// People tools
export const ListPeopleInput = z.object({
  query: z.string().optional().nullable(),
  limit: z.number().positive().optional().nullable(),
  offset: z.number().min(0).optional().nullable(),
  order_by: z.enum(["name", "gramps_id", "change"]).optional().nullable(),
  ascending: z.boolean().optional().nullable(),
});
export const ListPeopleOutput = z.object({
  total: z.number(),
  items: z.array(Person),
});

export const GetPersonInput = HandleOrGrampsId;
export const GetPersonOutput = z.object({
  person: Person,
});

export const SearchPeopleInput = z.object({
  text: z.string(),
  limit: z.number().positive().optional().nullable(),
});
export const SearchPeopleOutput = z.object({
  items: z.array(Person),
});

export const CreatePersonInput = z.object({
  primary_name: z.object({
    first_name: z.string(),
    surname: z.string(),
  }),
  gender: Gender.optional().nullable(),
  birth: z.object({
    date: z.string().optional().nullable(),
    place_handle: z.string().optional().nullable(),
  }).optional(),
  death: z.object({
    date: z.string().optional().nullable(),
    place_handle: z.string().optional().nullable(),
  }).optional(),
  tags: z.array(z.string()).optional().default([]),
});
export const CreatePersonOutput = z.object({
  person: Person,
});

export const UpdatePersonInput = z.object({
  handle: z.string(),
  primary_name: z.object({
    first_name: z.string().optional().nullable(),
    surname: z.string().optional().nullable(),
  }).optional(),
  gender: Gender.optional().nullable(),
  birth: z.object({
    date: z.string().optional().nullable(),
    place_handle: z.string().optional().nullable(),
  }).optional(),
  death: z.object({
    date: z.string().optional().nullable(),
    place_handle: z.string().optional().nullable(),
  }).optional(),
  tags: z.array(z.string()).optional(),
});
export const UpdatePersonOutput = z.object({
  person: Person,
});

export const DeletePersonInput = z.object({
  handle: z.string(),
});
export const DeletePersonOutput = z.object({
  success: z.boolean(),
  message: z.string(),
});

// Family tools
export const ListFamiliesInput = PaginationParams;
export const ListFamiliesOutput = z.object({
  total: z.number(),
  items: z.array(Family),
});

export const GetFamilyInput = HandleOrGrampsId;
export const GetFamilyOutput = z.object({
  family: Family,
});

export const CreateFamilyInput = z.object({
  parent_handles: z.array(z.string()),
  child_handles: z.array(z.string()),
  marriage_event: z.object({
    date: z.string().optional().nullable(),
    place_handle: z.string().optional().nullable(),
  }).optional(),
});
export const CreateFamilyOutput = z.object({
  family: Family,
});

export const UpdateFamilyInput = z.object({
  handle: z.string(),
  parent_handles: z.array(z.string()).optional().nullable(),
  child_handles: z.array(z.string()).optional().nullable(),
  marriage_event_handle: z.string().optional().nullable(),
});
export const UpdateFamilyOutput = z.object({
  family: Family,
});

// Event tools
export const ListEventsInput = z.object({
  type: z.string().optional().nullable(),
}).merge(PaginationParams);
export const ListEventsOutput = z.object({
  total: z.number(),
  items: z.array(Event),
});

export const GetEventInput = HandleOrGrampsId;
export const GetEventOutput = z.object({
  event: Event,
});

export const CreateEventInput = z.object({
  type: z.string(),
  date: z.string().optional().nullable(),
  place_handle: z.string().optional().nullable(),
  description: z.string().optional().nullable(),
  tags: z.array(z.string()).optional().default([]),
});
export const CreateEventOutput = z.object({
  event: Event,
});

// Place tools
export const ListPlacesInput = z.object({
  query: z.string().optional().nullable(),
}).merge(PaginationParams);
export const ListPlacesOutput = z.object({
  total: z.number(),
  items: z.array(Place),
});

export const GetPlaceInput = HandleOrGrampsId;
export const GetPlaceOutput = z.object({
  place: Place,
});

export const CreatePlaceInput = z.object({
  title: z.string(),
  latitude: z.number().optional().nullable(),
  longitude: z.number().optional().nullable(),
  code: z.string().optional().nullable(),
  place_type: z.string().optional().nullable(),
  tags: z.array(z.string()).optional().default([]),
});
export const CreatePlaceOutput = z.object({
  place: Place,
});

// Navigation helper tools
export const GetPersonWithFamilyInput = z.object({
  handle: z.string(),
});
export const GetPersonWithFamilyOutput = z.object({
  person: Person,
  families_as_child: z.array(Family),
  families_as_spouse: z.array(Family),
});

export const GetAncestorsInput = z.object({
  handle: z.string(),
  max_generations: z.number().positive(),
});
export const GetAncestorsOutput = z.object({
  root_handle: z.string(),
  generations: z.array(Generation),
  people: z.record(z.string(), Person),
  families: z.record(z.string(), Family),
});

export const GetDescendantsInput = z.object({
  handle: z.string(),
  max_generations: z.number().positive(),
});
export const GetDescendantsOutput = z.object({
  root_handle: z.string(),
  generations: z.array(Generation),
  people: z.record(z.string(), Person),
  families: z.record(z.string(), Family),
});

// Type exports
export type HealthInput = z.infer<typeof HealthInput>;
export type HealthOutput = z.infer<typeof HealthOutput>;

export type ListPeopleInput = z.infer<typeof ListPeopleInput>;
export type ListPeopleOutput = z.infer<typeof ListPeopleOutput>;
export type GetPersonInput = z.infer<typeof GetPersonInput>;
export type GetPersonOutput = z.infer<typeof GetPersonOutput>;
export type SearchPeopleInput = z.infer<typeof SearchPeopleInput>;
export type SearchPeopleOutput = z.infer<typeof SearchPeopleOutput>;
export type CreatePersonInput = z.infer<typeof CreatePersonInput>;
export type CreatePersonOutput = z.infer<typeof CreatePersonOutput>;
export type UpdatePersonInput = z.infer<typeof UpdatePersonInput>;
export type UpdatePersonOutput = z.infer<typeof UpdatePersonOutput>;
export type DeletePersonInput = z.infer<typeof DeletePersonInput>;
export type DeletePersonOutput = z.infer<typeof DeletePersonOutput>;

export type ListFamiliesInput = z.infer<typeof ListFamiliesInput>;
export type ListFamiliesOutput = z.infer<typeof ListFamiliesOutput>;
export type GetFamilyInput = z.infer<typeof GetFamilyInput>;
export type GetFamilyOutput = z.infer<typeof GetFamilyOutput>;
export type CreateFamilyInput = z.infer<typeof CreateFamilyInput>;
export type CreateFamilyOutput = z.infer<typeof CreateFamilyOutput>;
export type UpdateFamilyInput = z.infer<typeof UpdateFamilyInput>;
export type UpdateFamilyOutput = z.infer<typeof UpdateFamilyOutput>;

export type ListEventsInput = z.infer<typeof ListEventsInput>;
export type ListEventsOutput = z.infer<typeof ListEventsOutput>;
export type GetEventInput = z.infer<typeof GetEventInput>;
export type GetEventOutput = z.infer<typeof GetEventOutput>;
export type CreateEventInput = z.infer<typeof CreateEventInput>;
export type CreateEventOutput = z.infer<typeof CreateEventOutput>;

export type ListPlacesInput = z.infer<typeof ListPlacesInput>;
export type ListPlacesOutput = z.infer<typeof ListPlacesOutput>;
export type GetPlaceInput = z.infer<typeof GetPlaceInput>;
export type GetPlaceOutput = z.infer<typeof GetPlaceOutput>;
export type CreatePlaceInput = z.infer<typeof CreatePlaceInput>;
export type CreatePlaceOutput = z.infer<typeof CreatePlaceOutput>;

export type GetPersonWithFamilyInput = z.infer<typeof GetPersonWithFamilyInput>;
export type GetPersonWithFamilyOutput = z.infer<typeof GetPersonWithFamilyOutput>;
export type GetAncestorsInput = z.infer<typeof GetAncestorsInput>;
export type GetAncestorsOutput = z.infer<typeof GetAncestorsOutput>;
export type GetDescendantsInput = z.infer<typeof GetDescendantsInput>;
export type GetDescendantsOutput = z.infer<typeof GetDescendantsOutput>;