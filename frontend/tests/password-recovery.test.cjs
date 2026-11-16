/* global __dirname */
const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const { FirebaseError } = require('firebase/app');

function load(relative, dependencies) {
  const filename = path.resolve(__dirname, '..', relative);
  const { outputText } = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    fileName: filename,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021,
      jsx: ts.JsxEmit.ReactJSX, esModuleInterop: false },
  });
  const exportsObject = {};
  new Function('exports', 'require', outputText)(exportsObject, name => {
    assert(Object.hasOwn(dependencies, name), `Unexpected dependency ${name}`);
    return dependencies[name];
  });
  return exportsObject;
}
const validation = load('utils/auth-validation.ts', {});
function service(send) {
  const auth = { name: 'synthetic-auth' };
  return { auth, ...load('services/auth.ts', {
    '@/lib/firebase': { auth }, '@/utils/auth-validation': validation,
    'firebase/app': { FirebaseError }, 'firebase/auth': { sendPasswordResetEmail: send },
  }) };
}
const tick = () => new Promise(resolve => setImmediate(resolve));

// Execute real screen handlers with stateful hooks and external UI hosts isolated.
// Firebase Auth is injected; these tests never contact Firebase or send email.
function mount(send = async () => {}, platform = 'web', login = false) {
  const hooks = [], navigation = [], requests = [];
  let cursor = 0, tree;
  const authService = service(async (...args) => { requests.push(args); return send(...args); });
  const state = initial => {
    const index = cursor++;
    if (!(index in hooks)) hooks[index] = initial;
    return [hooks[index], value => { hooks[index] = typeof value === 'function' ? value(hooks[index]) : value; }];
  };
  const element = (type, props) => ({ type, props: props ?? {} });
  const screen = load(login ? 'app/(auth)/login.tsx' : 'app/(auth)/forgot-password.tsx', {
    react: { useState: state, useRef: initial => { const [ref] = state({ current: initial }); return ref; } },
    'react/jsx-runtime': { jsx: element, jsxs: element, Fragment: 'Fragment' },
    'react-native': { KeyboardAvoidingView: 'KeyboardAvoidingView', ScrollView: 'ScrollView',
      Pressable: 'Pressable', Text: 'Text', View: 'View', Platform: { OS: platform },
      Alert: { alert() { assert.fail('Recovery navigation must not show an alert'); } }, StyleSheet: { create: value => value } },
    '@/components/CustomButton': { default: 'Button' }, '@/components/CustomInput': { default: 'Input' },
    '@/components/Logo': { default: 'Logo' }, '@/components/PasswordInput': { default: 'PasswordInput' },
    '@/constants/colors': { COLORS: {} }, '@/services/auth': authService,
    '@/utils/auth-validation': validation, '@/lib/firebase': { auth: authService.auth },
    'firebase/auth': { signInWithEmailAndPassword() { assert.fail('Forgot Password must not sign in'); } },
    'expo-router': { Link: 'Link', router: {
      push: href => navigation.push(['push', href]), replace: href => navigation.push(['replace', href]),
    } },
  }).default;
  const render = () => { cursor = 0; tree = screen(); return tree; };
  const nodes = () => {
    const found = [];
    function visit(node) {
      if (Array.isArray(node)) node.forEach(visit);
      else if (node && typeof node === 'object' && node.props) { found.push(node); visit(node.props.children); }
    }
    visit(tree); return found;
  };
  const text = () => {
    const found = [];
    function visit(node) {
      if (typeof node === 'string') found.push(node);
      else if (Array.isArray(node)) node.forEach(visit);
      else if (node?.props) visit(node.props.children);
    }
    visit(tree); return found.join(' ');
  };
  render();
  return { requests, navigation, render, nodes, text,
    email(value) { nodes().find(node => node.type === 'Input').props.onChangeText(value); render(); },
    button() { return nodes().find(node => node.type === 'Button'); },
    async submit() { this.button().props.onPress(); await tick(); render(); },
    back() { nodes().find(node => node.type === 'Pressable').props.onPress(); },
  };
}

test('reset helper normalizes the address and calls only Firebase Authentication', async () => {
  let received;
  const api = service(async (...args) => { received = args; });
  await api.requestPasswordReset('  Person@Example.test  ');
  assert.deepEqual(received, [api.auth, 'person@example.test']);
});

test('invalid email addresses never reach Firebase', async () => {
  const api = service(async () => assert.fail('Invalid email reached Firebase'));
  for (const value of ['', 'not-an-email', 'name@', 'name @example.test']) {
    await assert.rejects(api.requestPasswordReset(value), /valid email address/);
    const view = mount(); view.email(value); await view.submit();
    assert.match(view.text(), /Enter a valid email address/);
    assert.equal(view.requests.length, 0);
  }
});

test('successful, nonexistent, and disabled accounts show identical neutral confirmation', async () => {
  const messages = [];
  for (const code of [null, 'auth/user-not-found', 'auth/user-disabled']) {
    const view = mount(async () => { if (code) throw new FirebaseError(code, 'Private account detail'); });
    view.email('person@example.test'); await view.submit(); messages.push(view.text());
    assert.match(view.text(), /If an account exists for that email address/);
    assert.equal(view.button(), undefined);
    assert.equal(view.requests.length, 1);
    assert(!view.text().includes('Private account detail'));
  }
  assert.equal(new Set(messages).size, 1);
});

test('network failures and rate limiting give safe retry messages and reset loading', async () => {
  for (const [code, expected] of [['auth/network-request-failed', /internet connection/],
    ['auth/too-many-requests', /wait a few minutes/], ['auth/invalid-email', /valid email address/]]) {
    const view = mount(async () => { throw new FirebaseError(code, 'Private account detail'); });
    view.email('person@example.test'); await view.submit();
    assert.match(view.text(), expected);
    assert.equal(view.button().props.loading, false);
    assert.equal(view.button().props.disabled, false);
    assert(!view.text().includes('If an account exists'));
    assert(!view.text().includes('Private account detail'));
  }
});

test('unexpected errors never expose raw provider or account information', async () => {
  for (const error of [new FirebaseError('auth/internal-error', 'Private account detail'), new Error('Private account detail')]) {
    const view = mount(async () => { throw error; }); view.email('person@example.test'); await view.submit();
    assert.match(view.text(), /Unable to request a reset email right now/);
    assert(!view.text().includes(error.message));
  }
});

test('rapid taps and keyboard submit cannot create duplicate in-flight requests', async () => {
  let finish;
  const view = mount(() => new Promise(resolve => { finish = resolve; }));
  view.email('person@example.test');
  const press = view.button().props.onPress;
  press(); press(); view.render();
  view.nodes().find(node => node.type === 'Input').props.onSubmitEditing();
  await tick(); view.render();
  assert.equal(view.requests.length, 1);
  assert.equal(view.button().props.loading, true);
  assert.equal(view.nodes().find(node => node.type === 'Input').props.editable, false);
  finish(); await tick(); view.render();
  assert.match(view.text(), /Check your email/);
});

test('a failed submission can be edited and retried manually', async () => {
  let attempts = 0;
  const view = mount(async () => { if (++attempts === 1) throw new FirebaseError('auth/network-request-failed', 'offline'); });
  view.email('person@example.test'); await view.submit(); assert.match(view.text(), /internet connection/);
  view.email('other@example.test'); assert(!view.text().includes('internet connection'));
  await view.submit(); assert.match(view.text(), /Check your email/); assert.equal(view.requests.length, 2);
});

test('login links to recovery without requiring an email or sending a request', () => {
  const view = mount(undefined, 'web', true); view.back();
  assert.deepEqual(view.navigation, [['push', '/(auth)/forgot-password']]);
  assert.equal(view.requests.length, 0);
});

test('recovery supports iOS/web and returns directly to login, including direct entry', () => {
  for (const platform of ['ios', 'web']) {
    const view = mount(undefined, platform); view.back();
    assert.deepEqual(view.navigation, [['replace', '/(auth)/login']]);
    assert.equal(view.nodes()[0].props.behavior, platform === 'ios' ? 'padding' : undefined);
  }
});
