import assert from 'node:assert/strict';
import test from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { AccessDenied, FOOTER, PvUser } from './PvChrome';
import { PvError, PvErrorBoundary } from './PvError';
import { SignIn } from './SignIn';

const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

test('SignIn renders User ID, a masked Password, Log In and the message', () => {
  const html = renderToStaticMarkup(<SignIn submit={async () => null} initialMessage="Invalid user ID or password." />);
  assert.match(html, /data-testid="pv-login-user"/);
  assert.match(html, /<input[^>]*data-testid="pv-login-pwd"[^>]*type="password"/);
  assert.match(text(html), /User ID Password Log In Invalid user ID or password\./);
  assert.ok(html.includes(FOOTER));
});

test('PvError shows the Support message', () => {
  assert.match(text(renderToStaticMarkup(<PvError />)), /An error has occurred\. Please contact Support \(ext\. 4417\)\./);
});

test('PvUser shows Logged in as and Log out; AccessDenied shows the message', () => {
  assert.match(text(renderToStaticMarkup(<PvUser userName="JSMITH" onLogout={() => {}} />)), /^Logged in as: JSMITH Log out$/);
  assert.equal(text(renderToStaticMarkup(<AccessDenied message="You do not have access to that page." />)), 'You do not have access to that page.');
});

test('PvErrorBoundary renders the Error screen when a child throws', () => {
  const Boom = () => { throw new Error('boom'); };
  const err = console.error;
  console.error = () => {};
  try {
    assert.equal(PvErrorBoundary.getDerivedStateFromError().failed, true);
    const ok = renderToStaticMarkup(<PvErrorBoundary><span>fine</span></PvErrorBoundary>);
    assert.equal(ok, '<span>fine</span>');
    let called = false;
    const b = new PvErrorBoundary({ children: <Boom />, onError: () => { called = true; } });
    b.componentDidCatch(new Error('boom'));
    assert.equal(called, true);
    b.state = { failed: true };
    assert.match(text(renderToStaticMarkup(<>{b.render()}</>)), /An error has occurred/);
  } finally { console.error = err; }
});
