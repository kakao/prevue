import { checked, object, request, type Data, type HttpResponse, type Input } from '../input.js';
import { routes } from './contract.js';

export { signedPath } from './contract.js';
type Routes = typeof routes;
export type ViewerRoute = keyof Routes;
type Variant = { required: string; optional: readonly string[] };
type Choice<T, V> = V extends Variant
  ? Required<Pick<T, V['required'] & keyof T>> & Partial<Record<Exclude<keyof T, V['required'] | V['optional'][number]>, never>>
  : never;
type Fields<R extends ViewerRoute> = Input<Routes[R]['fields']>;
export type ViewerInput<R extends ViewerRoute> = R extends ViewerRoute ? Fields<R> &
  (Routes[R] extends { variants: readonly (infer V)[] } ? Choice<Fields<R>, V> : unknown) : never;

type Path<P extends string> = P extends `${infer Prefix}{id}${infer Suffix}`
  ? `${Prefix}${string}${Suffix}` : P | `${P}?${string}`;
export type ViewerRequest =
  | { method: 'POST'; path: Extract<Routes[ViewerRoute], { method: 'POST' }>['path']; body: Data }
  | { method: 'GET'; path: Path<Extract<Routes[ViewerRoute], { method: 'GET' }>['path']> };
export type ViewerTransport = (request: ViewerRequest) => Promise<HttpResponse>;

export function viewerRequest<R extends ViewerRoute>(route: R, input: ViewerInput<NoInfer<R>>): ViewerRequest {
  if (!Object.hasOwn(routes, route)) throw new TypeError('Unknown viewer route');
  const spec = routes[route];
  const values = checked(spec.fields, input);
  if ('variants' in spec && !spec.variants.some(({ required, optional }: Variant) =>
    Object.hasOwn(values, required) && Object.keys(values).every(key => key === required || optional.includes(key)))) {
    throw new TypeError('Invalid combination: ' + route);
  }
  let path: string = spec.path;
  if (path.includes('{id}')) {
    if (!values.id) throw new TypeError('Missing image id');
    path = path.replace('{id}', encodeURIComponent(String(values.id)));
    delete values.id;
  }
  return request(spec.method, path, values) as ViewerRequest;
}

type PostResult = { ok: boolean; error?: string };
export type ViewerResult<R extends ViewerRoute> = {
  status: number;
  completion: Routes[R]['completion'];
  reply: Routes[R]['reply'];
  body: Routes[R]['method'] extends 'POST' ? PostResult : unknown;
} | { status: number; completion: 'failed'; body: unknown };

export async function sendViewer<R extends ViewerRoute>(
  transport: ViewerTransport, route: R, input: ViewerInput<NoInfer<R>>,
): Promise<ViewerResult<R>> {
  const { status, body } = await transport(viewerRequest(route, input));
  const spec = routes[route];
  if (status < 200 || status >= 300) return { status, completion: 'failed', body };
  if (spec.method === 'POST' && (!object(body) || typeof body.ok !== 'boolean' ||
      ('error' in body && typeof body.error !== 'string') || (spec.completion === 'accepted' && !body.ok))) {
    throw new TypeError('Invalid viewer result: ' + route);
  }
  return { status, body, reply: spec.reply, completion: spec.completion } as ViewerResult<R>;
}
