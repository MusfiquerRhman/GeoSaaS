import { routes } from "./url.config";
export const moduleMap = [
  { id: "employees", label: "Employees", href: routes.employees },
  { id: "activity", label: "Activity", href: routes.jobs },
] as const;
