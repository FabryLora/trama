#[path = "../store.rs"]
#[allow(dead_code)]
mod store;
fn main() -> anyhow::Result<()> {
    let mut args = std::env::args_os().skip(1);
    let legacy = args.next().expect("original data folder");
    let root = args.next().expect("destination folder");
    store::Store::new(root.into(), legacy.into())?.verify()
}
