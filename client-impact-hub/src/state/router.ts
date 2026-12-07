import { useEffect, useState } from "react";

// Hash routing: works from a file:// URL, no server needed.
export type Route =
  | { name: "review" }
  | { name: "portfolio" }
  | { name: "actions" }
  | { name: "reviews" }
  | { name: "customers" }
  | { name: "contracts" }
  | { name: "settings" }
  | { name: "new" }
  | { name: "edit"; id: string };

function parse(hash: string): Route {
  const parts = hash.replace(/^#\/?/, "").split("/").filter(Boolean);
  switch (parts[0]) {
    case "portfolio":
    case "actions":
    case "reviews":
    case "customers":
    case "contracts":
    case "settings":
      return { name: parts[0] };
    case "item":
      if (parts[1] === "new") return { name: "new" };
      if (parts[1]) return { name: "edit", id: parts[1] };
      return { name: "portfolio" };
    default:
      return { name: "review" };
  }
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parse(location.hash));
  useEffect(() => {
    const on = () => {
      setRoute(parse(location.hash));
      window.scrollTo(0, 0);
    };
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);
  return route;
}

export const go = (path: string) => {
  location.hash = `#/${path}`;
};
