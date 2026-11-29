// A publish that is already in flight must finish before a later privacy
// change or delete for the same record. Other run and backup ids are independent.
const writing = new Map<string, Promise<Response>>();

export const orderedRelayWrite = async (
  url: string, init: RequestInit, fetchImpl: typeof fetch,
): Promise<Response> => {
  const previous = writing.get(url);
  const send = () => fetchImpl(url, init);
  const pending = previous ? previous.then(send, send) : send();
  writing.set(url, pending);
  try {
    return await pending;
  } finally {
    if (writing.get(url) === pending) writing.delete(url);
  }
};
