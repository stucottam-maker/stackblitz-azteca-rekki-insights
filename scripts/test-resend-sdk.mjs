// Use the installed Resend SDK with a synthetic transport. No real email or credentials.
import test from 'node:test';
import assert from 'node:assert/strict';

test('HTML and text emails do not require the optional React email renderer',async()=>{
  const previous=globalThis.fetch;
  let calls=0;
  globalThis.fetch=async(input,init)=>{
    calls++;
    const url=String(input instanceof Request ? input.url : input);
    assert.match(url,/^https:\/\/api\.resend\.com\/emails$/);
    const payload=init?.body ? JSON.parse(String(init.body)) : await input.json();
    assert.equal(payload.subject,'Synthetic order');
    assert.equal(payload.html,'<p>Fixture only</p>');
    assert.equal(payload.text,'Fixture only');
    return new Response(JSON.stringify({id:'synthetic-email'}),{status:200,headers:{'Content-Type':'application/json'}});
  };
  try {
    const {Resend}=await import('resend');
    const result=await new Resend('re_fixture_not_real').emails.send({
      from:'orders@example.invalid',to:['test@example.invalid'],subject:'Synthetic order',
      html:'<p>Fixture only</p>',text:'Fixture only',
    });
    assert.equal(result.error,null);
    assert.equal(result.data?.id,'synthetic-email');
    assert.equal(calls,1);
  } finally {globalThis.fetch=previous;}
});
