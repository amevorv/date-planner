/** Address of the code-checking service in worker/. While this is empty, codes and sign-in stay hidden. */
export const SERVICE_URL: string =
  import.meta.env.VITE_SERVICE_URL ?? 'https://date-planner-codes.date-planner-amv.workers.dev';
