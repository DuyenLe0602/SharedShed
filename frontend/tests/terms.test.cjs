/* global __dirname */
const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const { load } = require('./helpers/pickup-assignment.cjs');
const policy = load('constants/terms.ts', {});
const utilities = load('utils/terms.ts', {'@/constants/terms':policy});
const current = { acceptedTermsVersion: policy.CURRENT_TERMS_VERSION, acceptedTermsAt: { toMillis:()=>1000 } };
const tick = () => new Promise(resolve=>setImmediate(resolve));
function service(record = null, fail = false) {
  const writes=[], signedOut=[], stamp={serverTimestamp:true};
  const api=load('services/terms.ts',{
    '@/lib/firebase':{auth:{currentUser:{uid:'synthetic-user'}},db:{},functions:{}}, '@/constants/terms':policy,'@/utils/terms':utilities,
    'firebase/firestore':{doc:(_db,...parts)=>parts.join('/'),serverTimestamp:()=>stamp,
      runTransaction:async(_db,fn)=>fn({get:async()=>({exists:()=>Boolean(record),data:()=>record}),set:(...args)=>{if(fail)throw new Error('offline');writes.push(args);}})},
    'firebase/auth':{signOut:async()=>signedOut.push(true)},'firebase/functions':{httpsCallable:()=>async()=>({data:{}})},
  });return{api,writes,signedOut,stamp};
}
function screen({accepted=false,loading=false,failure=false,signoutFailure=false}={}) {
  const state=[],effects=[],calls=[],navigation=[];let cursor,tree,dirty;
  const profile={user:{uid:'synthetic-user'},profile:{onboardingCompleted:true}},access={data:null,accepted,loading,error:null,retry(){}};
  const useState=initial=>{const i=cursor++;if(!(i in state))state[i]=initial;return[state[i],value=>{const next=typeof value==='function'?value(state[i]):value;if(!Object.is(next,state[i])){state[i]=next;dirty=true;}}];};
  const react={useState,useRef:initial=>{const [value]=useState({current:initial});return value;},
    useEffect(fn,deps){const i=cursor++,old=state[i];if(!old||deps.some((x,j)=>!Object.is(x,old[j])))effects.push(fn);state[i]=deps;}};
  const element=(type,props)=>({type,props:props??{}});
  const component=load('app/terms.tsx',{
    react,'react/jsx-runtime':{jsx:element,jsxs:element,Fragment:'Fragment'},
    'react-native':{ActivityIndicator:'Spinner',Pressable:'Pressable',ScrollView:'ScrollView',Text:'Text',View:'View',StyleSheet:{create:x=>x}},
    'expo-router':{router:{replace:x=>navigation.push(x)}},'@/components/CustomButton':{__esModule:true,default:'Button'},'@/constants/colors':{COLORS:{}},'@/constants/terms':policy,
    '@/context/ProfileContext':{useProfileContext:()=>profile},'@/context/TermsContext':{useTerms:()=>access},
    '@/services/terms':{acceptCurrentTerms:async()=>{calls.push('accept');if(failure)throw new Error('offline');},declineTerms:async()=>{calls.push('signout');if(signoutFailure)throw new Error('offline');}},
  }).default;
  function render(){for(let n=0;n<20;n++){dirty=false;cursor=0;tree=component();while(effects.length)effects.shift()();if(!dirty)return;}throw new Error('Render did not settle');}
  function nodes(){const found=[];function visit(node){if(Array.isArray(node))node.forEach(visit);else if(node?.props){found.push(node);visit(node.props.children);}}visit(tree);return found;}
  function text(node){if(typeof node==='string')return node;if(Array.isArray(node))return node.map(text).join(' ');return node?.props?text(node.props.children):'';}
  render();return{calls,navigation,access,profile,render,nodes,text:()=>text(tree),
    checkbox:()=>nodes().find(n=>n.props.accessibilityRole==='checkbox'),button:()=>nodes().find(n=>n.type==='Button'),
    async continue(){this.button().props.onPress();await tick();render();},
    async decline(){nodes().find(n=>n.type==='Pressable'&&text(n).includes('Decline')).props.onPress();await tick();render();}};
}

test('required item policy is present and app/rules versions match',()=>{
  const text=policy.TERMS_SECTIONS.map(s=>s.text).join(' ').toLowerCase();
  for(const term of ['senior design prototype','legal, safe, non-perishable','weapons','firearms','ammunition','drugs','alcohol','tobacco','vaping products','food','hazardous materials','stolen goods','illegal','permanent account termination'])assert(text.includes(term),term);
  assert(fs.readFileSync(path.resolve(__dirname,'../../firestore.rules'),'utf8').includes(policy.CURRENT_TERMS_VERSION));
});
test('new/existing users must accept; current acceptance skips the gate and a new version restores it',()=>{
  assert.equal(utilities.termsDestination(false,null,false),'/(auth)/login');
  assert.equal(utilities.termsDestination(true,null,false),'/terms');assert.equal(utilities.termsDestination(true,null,true),'/terms');
  assert.equal(utilities.termsDestination(true,current,true),'/(tabs)/home');assert.equal(utilities.termsDestination(true,current,false),'/onboarding');
  assert.equal(utilities.termsDestination(true,{...current,acceptedTermsVersion:'older'},true),'/terms');assert.equal(utilities.hasAcceptedTerms(current,'next'),false);
  assert.equal(utilities.hasAcceptedTerms({...current,acceptedTermsAt:null}),false);
});
test('acceptance stores only the current version and server timestamp',async()=>{
  for(const prior of [null,{acceptedTermsVersion:'older'}]){
    const s=service(prior);await s.api.acceptCurrentTerms();assert.equal(s.writes.length,1);
    assert.equal(s.writes[0][0],'termsAcceptances/synthetic-user');assert.equal(s.writes[0][1].acceptedTermsVersion,policy.CURRENT_TERMS_VERSION);
    assert.equal(s.writes[0][1].acceptedTermsAt,s.stamp);assert.deepEqual(Object.keys(s.writes[0][1]).sort(),['acceptedTermsAt','acceptedTermsVersion']);assert.equal(s.writes[0].length,2);
  }
});
test('current acceptance is idempotent and write failures never grant acceptance',async()=>{
  const s=service(current);await s.api.acceptCurrentTerms();assert.equal(s.writes.length,0);
  await assert.rejects(service(null,true).api.acceptCurrentTerms(),/offline/);
});
test('agreement is unchecked and Continue waits for both the checkbox and server confirmation',async()=>{
  const view=screen();assert.equal(view.checkbox().props.accessibilityState.checked,false);assert.equal(view.button().props.disabled,true);
  await view.continue();assert.deepEqual(view.calls,[]);view.checkbox().props.onPress();view.render();assert.equal(view.button().props.disabled,false);
  await view.continue();assert.deepEqual(view.calls,['accept']);assert.deepEqual(view.navigation,[]);view.access.accepted=true;view.render();assert.deepEqual(view.navigation,['/(tabs)/home']);
});
test('failed acceptance stays gated with a visible retry message',async()=>{
  const view=screen({failure:true});view.checkbox().props.onPress();view.render();await view.continue();assert.match(view.text(),/could not be saved/);
  assert.equal(view.access.accepted,false);assert.deepEqual(view.navigation,[]);assert.equal(view.button().props.disabled,false);
});
test('decline signs out without accepting, even while access is checking',async()=>{
  for(const loading of [false,true]){const view=screen({loading});await view.decline();assert.deepEqual(view.calls,['signout']);assert.deepEqual(view.navigation,['/(auth)/login']);}
  const view=screen({signoutFailure:true});await view.decline();assert.deepEqual(view.navigation,[]);assert.match(view.text(),/Sign out could not finish/);
});
test('accepted Profile reading and anonymous reading have no agreement form',()=>{
  const accepted=screen({accepted:true});assert.equal(accepted.checkbox(),undefined);assert.equal(accepted.button(),undefined);
  const anonymous=screen();anonymous.profile.user=null;anonymous.render();assert.equal(anonymous.checkbox(),undefined);assert.deepEqual(anonymous.calls,[]);
});
test('another signed-in user cannot inherit a checked checkbox',()=>{
  const view=screen();view.checkbox().props.onPress();view.render();assert.equal(view.checkbox().props.accessibilityState.checked,true);
  view.profile.user={uid:'another-user'};view.render();assert.equal(view.checkbox().props.accessibilityState.checked,false);
});

test('a renewed acceptance requirement resets a previously viewed agreement',()=>{
  const view=screen({accepted:true});view.access.accepted=false;view.access.data={acceptedTermsVersion:'older'};view.render();
  assert.equal(view.checkbox().props.accessibilityState.checked,false);assert.equal(view.button().props.disabled,true);assert.deepEqual(view.calls,[]);
});

test('malformed timestamp data fails closed instead of crashing the access gate',()=>{
  assert.equal(utilities.hasAcceptedTerms({...current,acceptedTermsAt:{toMillis:'invalid'}}),false);
});


test('access listener requires a fresh server result, including after signing back into the same account',()=>{
  const states=[], effects=[];let cursor=0,dirty=false,tree,listener;const cleanups={};
  const profile={user:{uid:'same-user'}};
  const state=initial=>{const i=cursor++;if(!(i in states))states[i]=initial;return[states[i],value=>{const next=typeof value==='function'?value(states[i]):value;if(!Object.is(next,states[i])){states[i]=next;dirty=true;}}];};
  const react={createContext:()=>({Provider:'Provider'}),useState:state,useCallback:fn=>fn,useMemo:fn=>fn(),
    useEffect(fn,deps){const i=cursor++,old=states[i];if(!old||deps.some((x,j)=>!Object.is(x,old[j])))effects.push({i,fn});states[i]=deps;}};
  const component=load('context/TermsContext.tsx',{
    react,'react/jsx-runtime':{jsx:(type,props)=>({type,props})},
    'firebase/firestore':{doc:(_db,...parts)=>parts.join('/'),onSnapshot:(_ref,options,fn)=>{assert.equal(options.includeMetadataChanges,true);listener=fn;return()=>{};}},
    '@/lib/firebase':{db:{},firebaseEnvironment:{mode:'emulator'}},'@/context/ProfileContext':{useProfileContext:()=>profile},'@/utils/terms':utilities,
  }).TermsProvider;
  function render(){for(let i=0;i<20;i++){cursor=0;dirty=false;tree=component({children:null});while(effects.length){const {i,fn}=effects.shift();if(cleanups[i])cleanups[i]();cleanups[i]=fn();}if(!dirty)return tree.props.value;}throw Error('Render did not settle');}
  function emit(data,fromCache=false,hasPendingWrites=false){listener({exists:()=>Boolean(data),data:()=>data,metadata:{fromCache,hasPendingWrites}});return render();}
  assert.equal(render().loading,true);
  assert.equal(emit(current,true).loading,true);
  assert.equal(emit(current,false,true).loading,true);
  assert.equal(emit(current).loading,false);assert.equal(render().accepted,true);
  profile.user=null;assert.equal(render().accepted,false);
  profile.user={uid:'same-user'};assert.equal(render().loading,true);assert.equal(render().accepted,false);
  assert.equal(emit(null).accepted,false);
});


test('permission-denied is distinguished from connectivity without granting access or exposing raw data',()=>{
  assert.match(utilities.termsErrorMessage('permission-denied',false),/rules do not authorize/);
  assert.match(utilities.termsErrorMessage('permission-denied',true),/Local Firebase denied/);
  assert.match(utilities.termsErrorMessage('unavailable',false),/connection/);
  assert.match(utilities.termsErrorMessage('unauthenticated',false),/sign-in session/);
});
