import { QueryClient } from "@tanstack/react-query";
export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { staleTime: 15000, retry: false, refetchOnWindowFocus: true },
      mutations: { retry: false },
    },
  });
}
export function clearAccount(client: QueryClient) {
  client.clear();
}
