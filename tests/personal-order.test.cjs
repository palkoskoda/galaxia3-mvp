const {test}=require('node:test');
const assert=require('node:assert/strict');

test('one validation path prevents unavailable, closed, changed, outdated or stale picks in the email',async()=>{
  const {prepareOrderEmail,mealIdentity,selectionIssues}=await import('../frontend/src/personal/order-domain.mjs');
  const now=new Date('2026-12-30T08:00:00Z');
  const meal={code:'A',name:'Kuracie stehno',weight:'350g'};
  const days=[{date:'2027-01-04',meals:[meal,{code:'B',name:'Rezance',weight:''},{code:'C',name:'Rezeň',weight:''}]},{date:'2027-01-05',closed:true,meals:[]}];
  const base={weekStart:'2027-01-04',profile:{name:'Test',address:'Test 1',email:'test@example.com'},note:'',sendAt:null,selections:{'2027-01-04':{A:1}},mealIdentities:{'2027-01-04':{A:mealIdentity(meal)}}};
  const prepare=(order=base,menu=days,stale=false,instant=now)=>prepareOrderEmail(order,'https://example.com',menu,stale,instant);
  assert.match(prepare().text,/1xA/);
  assert.throws(()=>prepare({...base,selections:{'2027-01-04':{D:1}}}),/nie je v aktuálnej ponuke/);
  assert.throws(()=>prepare({...base,selections:{'2027-01-05':{A:1}}}),/nie je v aktuálnej ponuke/);
  assert.throws(()=>prepare({...base,mealIdentities:{}}),/starší uložený výber/);
  const replacement=[{...days[0],meals:[{...meal,name:'Iné jedlo'}]}];
  assert.throws(()=>prepare(base,replacement),/ponuka sa zmenila/);
  assert.equal(selectionIssues(base,replacement,now)[0].canConfirm,true);
  assert.throws(()=>prepare(base,days,true),/obnov/);
  assert.throws(()=>prepare(base,days,false,new Date('2027-01-03T13:30:00Z')),/uplynul/);
  const reconfirmed={...base,mealIdentities:{'2027-01-04':{A:mealIdentity(replacement[0].meals[0])}}};
  assert.match(prepare(reconfirmed,replacement).text,/1xA/);
});
