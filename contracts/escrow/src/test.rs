use super::*;
use soroban_sdk::testutils::{Address as _, Ledger};

struct Fixture { e:Env,c:Address,t:Address,m:Address,f:Address,v:Address,i:BytesN<32>,a:BytesN<32>,b:BytesN<32> }
impl Fixture {
    fn new()->Self {
        let e=Env::default();
        e.mock_all_auths();
        let c=e.register(FixRelay,());
        let m=Address::generate(&e); let f=Address::generate(&e); let v=Address::generate(&e);
        let t=e.register_stellar_asset_contract_v2(m.clone()).address();
        token::StellarAssetClient::new(&e,&t).mint(&m,&100);
        let i=BytesN::from_array(&e,&[1;32]);
        let a=BytesN::from_array(&e,&[2;32]);
        let b=BytesN::from_array(&e,&[3;32]);
        Self{e,c,t,m,f,v,i,a,b}
    }
    fn api(&self)->FixRelayClient<'_> { FixRelayClient::new(&self.e,&self.c) }
    fn create(&self)->u32 { self.api().create(&self.m,&self.t,&self.f,&self.v,&80,&20,&100,&self.i) }
    fn balance(&self,a:&Address)->i128 { token::Client::new(&self.e,&self.t).balance(a) }
}

#[test]
fn exact_split_once() {
    let x=Fixture::new(); let id=x.create(); let c=x.api();
    assert_eq!(x.balance(&x.c),100);
    c.submit(&id,&x.a);
    c.verify(&id,&x.a,&true);
    assert!(c.try_approve(&id,&x.b).is_err());
    c.approve(&id,&x.a);
    assert_eq!(x.balance(&x.f),80);
    assert_eq!(x.balance(&x.v),20);
    assert_eq!(x.balance(&x.c),0);
    assert_eq!(c.get(&id).status,Status::Paid);
    assert!(c.try_approve(&id,&x.a).is_err());
}

#[test]
fn rejected_or_replaced_evidence_never_releases() {
    let x=Fixture::new(); let id=x.create(); let c=x.api();
    assert!(c.try_approve(&id,&x.a).is_err());
    c.submit(&id,&x.a);
    assert!(c.try_verify(&id,&x.b,&true).is_err());
    c.verify(&id,&x.a,&false);
    assert!(c.try_approve(&id,&x.a).is_err());
    assert!(c.try_submit(&id,&x.a).is_err());
    assert!(c.try_verify(&id,&x.a,&true).is_err());
    c.submit(&id,&x.b);
    assert!(c.try_approve(&id,&x.a).is_err());
    assert!(c.try_approve(&id,&x.b).is_err());
    assert_eq!(x.balance(&x.c),100);
}

#[test]
fn expiry_refunds_at_deadline() {
    let x=Fixture::new(); let id=x.create(); let c=x.api();
    assert!(c.try_refund(&id).is_err());
    c.submit(&id,&x.a);
    c.verify(&id,&x.a,&true);
    x.e.ledger().with_mut(|l|l.timestamp=100);
    assert!(c.try_approve(&id,&x.a).is_err());
    c.refund(&id);
    assert_eq!(x.balance(&x.m),100);
    assert_eq!(c.get(&id).status,Status::Refunded);
    assert!(c.try_refund(&id).is_err());
}

#[test]
fn refuses_overlapping_roles_and_zero_reward() {
    let x=Fixture::new(); let c=x.api();
    assert!(c.try_create(&x.m,&x.t,&x.f,&x.f,&80,&20,&100,&x.i).is_err());
    assert!(c.try_create(&x.m,&x.t,&x.f,&x.v,&80,&0,&100,&x.i).is_err());
    assert_eq!(x.balance(&x.m),100);
}

#[test]
fn missing_signer_is_rejected() {
    let x=Fixture::new(); let id=x.create(); let c=x.api();
    x.e.set_auths(&[]);
    assert!(c.try_submit(&id,&x.a).is_err());
}
