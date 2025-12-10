import "./style.css";
import { Lucid, Blockfrost, fromText} from "lucid-cardano";
import type { MintingPolicy, PolicyId, TxHash } from "lucid-cardano";

const BLOCKFROST_API_URL = "https://cardano-preprod.blockfrost.io/api/v0";
const BLOCKFROST_API_KEY = import.meta.env.VITE_BLOCKFROST_API_KEY as string;
const NETWORK = "Preprod";
const WALLET_ID = "lace";


// ----- DOM helpers ----- 
const getButton = (id: string): HTMLButtonElement | null => document.getElementById(id) as HTMLButtonElement | null;
const getInput = (id: string): HTMLInputElement | null => document.getElementById(id) as HTMLInputElement | null;
const getTextArea = (id: string): HTMLTextAreaElement | null => document.getElementById(id) as HTMLTextAreaElement | null;
const getSpan = (id: string): HTMLSpanElement | null => document.getElementById(id) as HTMLSpanElement | null;

const connectBtn = getButton("connectWalletBtn");
const mintBtn = getButton("mintNftBtn");
const walletAddressSpan = getSpan("walletAddress");
const policyIdSpan = getSpan("policyId");
const assetUnitSpan = getSpan("assetUnit");
const txHashSpan = getSpan("txHash");
const nftNameInput = getInput("nftName");
const nftDescriptionInput = getTextArea("nftDescription");
const nftImageUrlInput = getInput("nftImageUrl");

const createLucid = () : Promise<Lucid> => 
  Lucid.new(
    new Blockfrost(BLOCKFROST_API_URL,BLOCKFROST_API_KEY),
    NETWORK
  );

const lazySingleton = <T>(factory: () => Promise<T>) : () => Promise<T> => {
  let instance: Promise<T> | null = null;
  return () => {
    if(!instance){
      instance = factory()
    }
    return instance;
  };
}

const getLucid = lazySingleton(createLucid);

type StutusVarient = "info" | "error" | "success";

const statusText = document.getElementById("statusText") as HTMLSpanElement;

const setStatus = (message: string, variant: StutusVarient = "info"): void => {
  if (!statusText) return;

  statusText.textContent = message;

  const color = variant === "error" ? "#dc2626" : variant === "success" ? "#16a34a" : "#60a5fa";

  statusText.style.color = color;
};

type EnabledWallet = {api: any; name: string};

const enableWallet = async (): Promise<EnabledWallet> => {
  const cardano = (window as any).cardano;

  if(!cardano){
    throw new Error("No CIP-30 wallets found. Is Lace/Eternl/Nami installed?");
  }

  const wallet = cardano[WALLET_ID];
  if (!wallet){
    throw new Error(`Wallet "${WALLET_ID}" not found. Is it installed?`);
  }

  const api = await wallet.enable();
  return {api, name: WALLET_ID};
}

const connectWallet = async (): Promise<void> => {
  const btn = connectBtn;
  if(!btn) return;

  btn.classList.remove("connected", "error");
  btn.classList.add("connecting");
  btn.disabled = true;
  btn.textContent = "Connecting...";

  setStatus("");

  try {
    const lucid = await getLucid();
    const {api, name} = await enableWallet();

    lucid.selectWallet(api);
    const address = await lucid.wallet.address();

    if(walletAddressSpan){
      walletAddressSpan.textContent = address;
     }

    setStatus(`Connected to ${name}`, "success");
    btn.textContent = "Reconnect";
    btn.classList.remove("connecting");
    btn.classList.add("connected");

    if (mintBtn){
      mintBtn.disabled = false;
    }
  } catch (error: any) {
    console.error(error);
    alert(`Error: ${error?.message ?? error}`);
    setStatus(`Error: ${error?.message ?? error}`, "error");

    btn.textContent = "Retry Connect";
    btn.classList.remove("connecting");
    btn.classList.add("error");
  } finally {
    btn.disabled = false;
  }
}

// pure helper for NFT mint

const buildMetadata = (
  policyId: string,
  name: string,
  description: string,
  imageUrl: string

) : Record<string, unknown> =>({
  [policyId]:{
    [name]:{
      name,
      description,
      image: imageUrl
    }
  }
});

const makeAssetUnit = (policyId: string, name: string): string => policyId + fromText(name);

const createMintingPolicy = async(address:string): Promise<{policy: MintingPolicy; policyId: string}> =>{
  const lucid = await getLucid();
  const {paymentCredential} = lucid.utils.getAddressDetails(address);

  if(!paymentCredential?.hash){
    throw new Error("No payment credentials in address.");
  }

  const nativeScriptJson = {
    type: "sig",
    keyHash: paymentCredential.hash
  } as const;

  const mintingPolicy = lucid.utils.nativeScriptFromJson(nativeScriptJson);
  const policyId = lucid.utils.mintingPolicyToId(mintingPolicy);

  return {policy: mintingPolicy, policyId};
};

const mintNft = async (): Promise<void> => {
  setStatus("");
  try {
    const lucid = await getLucid();

    const address = await lucid.wallet.address().catch(() => null);

    if (!address){
      setStatus("Plese connect wallet first", "info");
      return;
    }

    if (!nftNameInput || !nftImageUrlInput || !nftDescriptionInput){
      throw new Error("Missing NFT input element");
    }

    const name = nftNameInput.value.trim();
    const description = nftDescriptionInput.value.trim();
    const imageUrl = nftImageUrlInput.value.trim();

    setStatus("Preparing minting policy...");

    const {policy, policyId} = await createMintingPolicy(address);
    const unit = makeAssetUnit(policyId, name);
    const metadata = buildMetadata(policyId, name, description, imageUrl);

    setStatus("Building transaction...");

    const tx = await lucid
      .newTx()
      .mintAssets({[unit]: 1n})
      .attachMintingPolicy(policy)
      .attachMetadata(721, metadata)
      .validTo(Date.now() + 10 * 60 * 1000)
      .complete();
    
    setStatus("Signing transaction...");

    const signed = await tx.sign().complete();

    setStatus("Submitting transaction...");

    const txHash: TxHash = await signed.submit();

    if(policyIdSpan) policyIdSpan.textContent = policyId;
    if(assetUnitSpan) assetUnitSpan.textContent = unit;
    if(txHashSpan) txHashSpan.textContent = txHash;

    setStatus("NFT minted successfully", "success");
    console.log("Tx submitted:", txHash);
  } catch (error: any) {
    console.error(error);
    const message = error?.message ?? String(error);
    setStatus(`Error: ${message}`, "error");
    alert(`Error: ${message}`);
  }
};

if (connectBtn){
  connectBtn.addEventListener("click", () =>{
    console.log("connectWallet clicked");
    void connectWallet();
  });

if (mintBtn){
  mintBtn.addEventListener("click", () =>{
    void mintNft();
  });
}
}