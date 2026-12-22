export type RouteName = "ping" | "pair" | "photo" | "place" | "record";

export type RouteMatch =
  | { kind: "match"; route: RouteName; id?: string }
  | { kind: "method"; allow: string[] }
  | { kind: "not-found" };

const GET = "GET";
const PUT = "PUT";
const POST = "POST";

/** The prefix of an address and the route it leads to; the part after the prefix is the id. */
const ITEM_ROUTES: Record<string, Exclude<RouteName, "ping" | "pair">> = {
  photos: "photo",
  places: "place",
  records: "record",
};

/**
 * Finds the route for a method and the path of the address (the query string is ignored).
 * The id is passed on exactly as written; refusing a bad one is the checker's job.
 */
export function matchRoute(method: string, target: string): RouteMatch {
  const path = target.split("?")[0] ?? "";

  if (path === "/ping") {
    return method === GET
      ? { kind: "match", route: "ping" }
      : { kind: "method", allow: [GET] };
  }
  if (path === "/pair") {
    return method === POST
      ? { kind: "match", route: "pair" }
      : { kind: "method", allow: [POST] };
  }
  const parts = /^\/([a-z]+)\/([^/]+)$/.exec(path);
  const prefix = parts?.[1];
  // hasOwn: a path like /constructor/x must not find something on the object's prototype.
  const route =
    prefix !== undefined && Object.hasOwn(ITEM_ROUTES, prefix)
      ? ITEM_ROUTES[prefix]
      : undefined;
  const id = parts?.[2];
  if (route === undefined || id === undefined) {
    return { kind: "not-found" };
  }
  return method === PUT
    ? { kind: "match", route, id }
    : { kind: "method", allow: [PUT] };
}
