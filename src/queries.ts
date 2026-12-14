import { ProxyHandlerStatic } from '@comunica/actor-http-proxy';
import { QueryEngine } from '@comunica/query-sparql';
import { Bindings, BindingsStream } from '@comunica/types';
import { DocumentType } from './types';
import { getHTMLExampleOfDocumentType, getShapeOfDocumentType } from '@lblod/lib-decision-shapes';
import { getDOMfromString } from './utils';
import { DOMNode } from 'html-dom-parser';

export * from './queries';

const engine = new QueryEngine();

export async function getPublicationFromFileContent(content: string): Promise<Bindings[]> {
  const bindingsStream: BindingsStream = await engine.queryBindings(
    `
        SELECT ?s ?p ?o 
        WHERE {
            ?s ?p ?o .
        }
    `,
    {
      sources: [
        {
          type: 'serialized',
          value: content,
          mediaType: 'text/html',
          baseIRI: 'http://example.org/',
        },
      ],
    },
  );

  return bindingsStream.toArray();
}

export async function getBindingsFromTurtleContent(content: string): Promise<Bindings[]> {
  const bindingsStream: BindingsStream = await engine.queryBindings(
    `
      SELECT ?s ?p ?o
      WHERE {
        ?s ?p ?o .
      }
    `,
    {
      sources: [
        {
          type: 'serialized',
          value: content,
          mediaType: 'text/turtle',
          baseIRI: 'http://example.org/',
        },
      ],
    },
  );

  return bindingsStream.toArray();
}

// Default maximum time in ms for fetchDocument to fetch a document
const DEFAULT_FETCH_TIMEOUT = 60000;

/* a fetch that aborts the request after timeout ms, also while the response body is still being read
  Comunica's own httpTimeout can't be used: its httpBodyTimeout calls response.body.on(), which the web streams
  of native fetch don't have, so every request fails, and without httpBodyTimeout a body that stalls isn't aborted.
*/
function fetchWithTimeout(timeout: number): typeof fetch {
  return (input, init) => {
    const signals = [AbortSignal.timeout(timeout), init?.signal].filter((s): s is AbortSignal => Boolean(s));
    const signal = signals.length > 1 ? AbortSignal.any(signals) : signals[0];
    return fetch(input, { ...init, signal });
  };
}

/* fetches a document (HTML with RDFa, Turtle, ...) and returns its triples
  param:
  - publicationLink: URL of the document
  - proxy: optional CORS proxy, prepended to the URL
  - options.timeout: maximum time in ms for the request, including reading the response body, by default
    60s; the request is aborted when it takes longer, with an error named TimeoutError
  returns:
  - the triples of the document as s/p/o bindings
*/
export async function fetchDocument(
  publicationLink: string,
  proxy?: string,
  options?: { timeout?: number },
): Promise<Bindings[]> {
  let proxyHandler;
  if (proxy) proxyHandler = new ProxyHandlerStatic(proxy);
  const timeout = options?.timeout ?? DEFAULT_FETCH_TIMEOUT;

  try {
    const bindingsStream: BindingsStream = await engine.queryBindings(
      `
        SELECT ?s ?p ?o
        WHERE {
            ?s ?p ?o .
        }
    `,
      {
        sources: [publicationLink],
        httpProxyHandler: proxyHandler,
        fetch: fetchWithTimeout(timeout),
      },
    );
    return await bindingsStream.toArray();
  } catch (e) {
    // Comunica caches a source per URL, also one that failed: drop it, so fetching the URL again retries it
    await engine.invalidateHttpCache(publicationLink);
    // AbortSignal.timeout aborts with a TimeoutError that doesn't say which URL timed out: add it, same name
    if ((e as Error)?.name === 'TimeoutError') {
      const error = new Error(`Fetching ${publicationLink} took longer than ${timeout}ms`, { cause: e });
      error.name = 'TimeoutError';
      throw error;
    }
    throw e;
  }
}

export async function getBlueprintOfDocumentType(documentType: string): Promise<Bindings[]> {
  const shape = getShapeOfDocumentType(documentType);

  const bindingsStream: BindingsStream = await engine.queryBindings(
    `
        SELECT ?s ?p ?o 
        WHERE {
            ?s ?p ?o .
        }    
        `,
    {
      sources: [
        {
          type: 'serialized',
          value: shape,
          mediaType: 'text/turtle',
          baseIRI: 'http://example.org/',
        },
      ],
    },
  );
  return bindingsStream.toArray();
}

export function getDocumentTypes(): DocumentType[] {
  return [
    {
      id: 'https://data.vlaanderen.be/id/concept/BesluitDocumentType/8e791b27-7600-4577-b24e-c7c29e0eb773',
      label: 'Notulen',
    },
    {
      id: 'https://data.vlaanderen.be/id/concept/BesluitDocumentType/3fa67785-ffdc-4b30-8880-2b99d97b4dee',
      label: 'Besluitenlijst',
    },
    {
      id: 'https://data.vlaanderen.be/id/concept/BesluitDocumentType/13fefad6-a9d6-4025-83b5-e4cbee3a8965',
      label: 'Agenda',
    },
  ];
}

export function getExampleURLOfDocumentType(documentType: string): string {
  const HOST = 'https://raw.githubusercontent.com/lblod/lib-decision-shapes/master/examples/';

  const exampleLink = {
    Notulen: HOST + 'notulen.html',
    Besluitenlijst: HOST + 'decision-list.html',
    Agenda: HOST + 'basic-agenda.html',
  };

  return exampleLink[documentType];
}

export function getExampleOfDocumentType(documentType: string): DOMNode[] {
  const example: string = getHTMLExampleOfDocumentType(documentType);
  return getDOMfromString(example);
}
