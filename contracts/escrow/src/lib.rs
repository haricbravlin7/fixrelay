#![no_std]
use soroban_sdk::{contract,contracterror,contractimpl,contracttype,token,Address,BytesN,Env};

#[contracttype]
#[derive(Clone,Debug,Eq,PartialEq)]
pub enum Status { Open, Paid, Refunded }

#[contracttype]
#[derive(Clone,Debug,Eq,PartialEq)]
pub struct Job {
    pub maintainer: Address,
    pub token: Address,
    pub fixer: Address,
    pub verifier: Address,
    pub fixer_reward: i128,
    pub verifier_reward: i128,
    pub deadline: u64,
    pub issue: BytesN<32>,
    pub commit: Option<BytesN<32>>,
    pub passed: Option<bool>,
    pub status: Status,
}

#[contracttype]
#[derive(Clone)]
enum Key { Next, Job(u32) }

#[contracterror]
#[derive(Copy,Clone,Debug,Eq,PartialEq)]
#[repr(u32)]
pub enum Error {
    Missing=1, Roles=2, Reward=3, Deadline=4, Closed=5,
    Commit=6, Unverified=7, Overflow=8, Asset=9,
}

#[contract]
pub struct FixRelay;

fn load(e:&Env,id:u32)->Result<Job,Error>{
    e.storage().persistent().get(&Key::Job(id)).ok_or(Error::Missing)
}
fn save(e:&Env,id:u32,j:&Job){
    let key=Key::Job(id);
    let s=e.storage().persistent();
    s.set(&key,j);
    s.extend_ttl(&key,17_280,120_960);
    e.storage().instance().extend_ttl(17_280,120_960);
}
fn working(e:&Env,j:&Job)->Result<(),Error>{
    if j.status!=Status::Open{return Err(Error::Closed);}
    if e.ledger().timestamp()>=j.deadline{return Err(Error::Deadline);}
    Ok(())
}

#[contractimpl]
impl FixRelay {
    #[allow(clippy::too_many_arguments)]
    pub fn create(e:Env,maintainer:Address,token:Address,fixer:Address,verifier:Address,
        fixer_reward:i128,verifier_reward:i128,deadline:u64,issue:BytesN<32>)->Result<u32,Error>{
        maintainer.require_auth();
        let contract=e.current_contract_address();
        if maintainer==fixer||maintainer==verifier||fixer==verifier||
           fixer==contract||verifier==contract||maintainer==contract{return Err(Error::Roles);}
        if fixer_reward<=0||verifier_reward<=0{return Err(Error::Reward);}
        let total=fixer_reward.checked_add(verifier_reward).ok_or(Error::Overflow)?;
        let now=e.ledger().timestamp();
        if deadline<=now||deadline-now>604_800{return Err(Error::Deadline);}
        let s=e.storage().instance();
        let id:u32=s.get(&Key::Next).unwrap_or(0);
        let next=id.checked_add(1).ok_or(Error::Overflow)?;
        s.set(&Key::Next,&next);
        // This MVP expects a trusted, standard Stellar Asset Contract.
        let t=token::Client::new(&e,&token);
        let before=t.balance(&contract);
        let j=Job{maintainer,token,fixer,verifier,fixer_reward,verifier_reward,deadline,
            issue,commit:None,passed:None,status:Status::Open};
        save(&e,id,&j);
        t.transfer(&j.maintainer,&contract,&total);
        if t.balance(&contract).checked_sub(before)!=Some(total){return Err(Error::Asset);}
        Ok(id)
    }

    pub fn submit(e:Env,id:u32,commit:BytesN<32>)->Result<(),Error>{
        let mut j=load(&e,id)?;
        working(&e,&j)?;
        j.fixer.require_auth();
        if j.commit.as_ref()==Some(&commit){return Err(Error::Commit);}
        j.commit=Some(commit);
        j.passed=None;
        save(&e,id,&j);
        Ok(())
    }

    pub fn verify(e:Env,id:u32,commit:BytesN<32>,passed:bool)->Result<(),Error>{
        let mut j=load(&e,id)?;
        working(&e,&j)?;
        j.verifier.require_auth();
        if j.commit.as_ref()!=Some(&commit)||j.passed.is_some(){return Err(Error::Commit);}
        j.passed=Some(passed);
        save(&e,id,&j);
        Ok(())
    }

    pub fn approve(e:Env,id:u32,commit:BytesN<32>)->Result<(),Error>{
        let mut j=load(&e,id)?;
        working(&e,&j)?;
        j.maintainer.require_auth();
        if j.commit.as_ref()!=Some(&commit){return Err(Error::Commit);}
        if j.passed!=Some(true){return Err(Error::Unverified);}
        j.status=Status::Paid;
        save(&e,id,&j);
        let t=token::Client::new(&e,&j.token);
        let from=e.current_contract_address();
        t.transfer(&from,&j.fixer,&j.fixer_reward);
        t.transfer(&from,&j.verifier,&j.verifier_reward);
        Ok(())
    }

    pub fn refund(e:Env,id:u32)->Result<(),Error>{
        let mut j=load(&e,id)?;
        if j.status!=Status::Open{return Err(Error::Closed);}
        if e.ledger().timestamp()<j.deadline{return Err(Error::Deadline);}
        j.maintainer.require_auth();
        let total=j.fixer_reward.checked_add(j.verifier_reward).ok_or(Error::Overflow)?;
        j.status=Status::Refunded;
        save(&e,id,&j);
        token::Client::new(&e,&j.token).transfer(&e.current_contract_address(),&j.maintainer,&total);
        Ok(())
    }

    pub fn get(e:Env,id:u32)->Result<Job,Error>{load(&e,id)}
}

#[cfg(test)]
mod test;
