/**
 * A part that is made when the console reaches its place, and is the same one afterwards. Parts
 * call each other, so they are declared together; whoever asks first makes it, which is why every
 * place of `ContentParts` names its parts in their order.
 */
export function part<Part>(make: () => Part): () => Part {
  let made: { readonly part: Part } | undefined;
  return () => (made ??= { part: make() }).part;
}
