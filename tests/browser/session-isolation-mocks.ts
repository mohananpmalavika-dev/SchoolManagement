export const fixture = {
  requests: [] as Array<(value: unknown) => void>,
  nextUser: null as unknown,
  routes: [] as string[],
};
export const apiClient = {
  get: () => new Promise(resolve => fixture.requests.push(resolve)),
  post: async () => ({ data: { user: fixture.nextUser } }),
};
export const api = {
  login: async () => ({ user: fixture.nextUser }),
  logout: async () => undefined,
};
const router = { replace: (url: string) => fixture.routes.push(url) };
export const useRouter = () => router;
export const registerServiceWorker = async () => undefined;
export const disableBackgroundPush = async () => undefined;
export const syncBackgroundPush = async () => undefined;
export const setQueueIdentity = () => undefined;
