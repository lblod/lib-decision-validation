import HttpRequestMock from 'http-request-mock';
import * as fs from 'fs';

// Responses the tests fetch, served instead of the network. Each file is named after its URL-encoded URL:
// - publications: the publications the tests validate
// - lblod-uris: the LBLOD URIs validatePublication dereferences (bestuurseenheden, bestuursorganen, mandatarissen, ...),
//   recorded from data.lblod.info
const MOCKED_RESPONSE_DIRS = ['tests/data/publications', 'tests/data/lblod-uris'];

export function setupMocker() {
  // setup() only patches fetch when there is a window: in Node it only intercepts the http/https modules, which
  // the native fetch Comunica uses bypasses. Requests that match no mock still go to the network.
  const mocker = HttpRequestMock.setupForFetch();

  for (const dir of MOCKED_RESPONSE_DIRS) {
    for (const file of fs.readdirSync(dir)) {
      mocker.mock({
        url: decodeURIComponent(file),
        method: 'get',
        delay: 0,
        status: 200,
        headers: {
          'content-type': 'text/html;charset=UTF-8',
        },
        body: fs.readFileSync(`${dir}/${file}`, 'utf8'),
      });
    }
  }
}
