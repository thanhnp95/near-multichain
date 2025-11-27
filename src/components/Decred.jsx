import { useState, useEffect } from "react";

import { useDebounce } from "../hooks/debounce";
import PropTypes from "prop-types";
import { SIGNET_CONTRACT, NetworkId } from "../config";
import { useWalletSelector } from "@near-wallet-selector/react-hook";
import { chainAdapters } from "chainsig.js";
import { bigIntToDecimal } from "../utils/bigIntToDecimal";

const dcrRpcAdapter = new chainAdapters.dcr.DCRRpcAdapters.Mempool(
  "https://testnet.dcrdata.org/insight/api",
);

const Decred = new chainAdapters.dcr.Decred({
  network: NetworkId,
  dcrRpcAdapter,
  contract: SIGNET_CONTRACT,
});

export function DecredView({ props: { setStatus } }) {
  const { signedAccountId, signAndSendTransactions } = useWalletSelector();

  // set receiver address
  const [receiverAddress, setReceiverAddress] = useState(
    "Tsi8DgJBrzoYMziCWcSUPCJsdKCmJPvS7nt",
  );
  const [transferAmount, setTransferAmount] = useState(1);
  const [isLoading, setIsLoading] = useState(false);
  const [currentStep, setCurrentStep] = useState("request");
  const [signedTransaction, setSignedTransaction] = useState(null);
  const [senderAddress, setSenderAddress] = useState("");
  const [senderPublicKey, setSenderPublicKey] = useState("");

  const [derivationPath, setDerivationPath] = useState("decred-1");
  const debouncedDerivationPath = useDebounce(derivationPath, 500);

  useEffect(() => {
    setSenderAddress("Waiting for you to stop typing...");
  }, [derivationPath]);

  useEffect(() => {
    setDcrAddress();

    async function setDcrAddress() {
      setStatus("Querying your address and balance");
      setSenderAddress(
        `Deriving address from path ${debouncedDerivationPath}...`,
      );

      const { address, publicKey } = await Decred.deriveAddressAndPublicKey(
        signedAccountId,
        debouncedDerivationPath,
      );
      setSenderAddress(address);
      setSenderPublicKey(publicKey);

      const balance = await Decred.getBalance(address);

      const decredBalance = bigIntToDecimal(balance.balance, balance.decimals);

      setStatus(
        `Your Decred address is: ${address}, balance: ${decredBalance} DCR`,
      );
    }
  }, [signedAccountId, debouncedDerivationPath, setStatus]);

  async function handleChainSignature() {
    setStatus("🏗️ Creating transaction");

    const { transaction, hashesToSign } =
      await Decred.prepareTransactionForSigning({
        publicKey: senderPublicKey,
        from: senderAddress,
        to: receiverAddress,
        value: transferAmount.toString(),
      });

    setStatus(
      "🕒 Asking MPC to sign the transaction, this might take a while...",
    );
    try {
      // await refreshNonce();
      const rsvSignatures = await SIGNET_CONTRACT.sign({
        payloads: hashesToSign,
        path: debouncedDerivationPath,
        keyType: "Ecdsa",
        signerAccount: {
          accountId: signedAccountId,
          signAndSendTransactions,
        },
      });

      if (!rsvSignatures) {
        throw new Error("No signature received");
      }

      const finalizedTransaction = Decred.finalizeTransactionSigning({
        transaction,
        rsvSignatures,
      });

      setStatus("✅ Signed payload ready to be relayed to the Decred network");
      setSignedTransaction(finalizedTransaction);
      setCurrentStep("relay");
    } catch (error) {
      console.log(error);
      setStatus(`❌ Error: ${error.message}`);
      setIsLoading(false);
    }
  }

  async function handleRelayTransaction() {
    setIsLoading(true);
    setStatus(
      "🔗 Relaying transaction to the Decred network... this might take a while",
    );

    try {
      const transactionHash = await Decred.broadcastTx(signedTransaction);

      setStatus(
        <>
          <a
            href={`https://testnet.dcrdata.org/tx/${transactionHash.hash}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            {" "}
            ✅ Successfully Broadcasted{" "}
          </a>
        </>,
      );
    } catch (error) {
      setStatus(`❌ Error: ${error.message}`);
    }

    setCurrentStep("request");
    setIsLoading(false);
  }

  const handleUIChainSignature = async () => {
    setIsLoading(true);
    await handleChainSignature();
    setIsLoading(false);
  };

  return (
    <>
      <div className="alert alert-info text-center" role="alert">
        You are working with <strong>Decred Testnet</strong>.
        <br />
        You can get funds from the faucet:
        <a
          href="https://faucet.decred.org/"
          target="_blank"
          rel="noopener noreferrer"
          className="alert-link"
        >
          faucet.decred.org
        </a>
      </div>
      <div className="row my-3">
        <label className="col-sm-2 col-form-label col-form-label-sm">
          Path:
        </label>
        <div className="col-sm-10">
          <input
            type="text"
            className="form-control form-control-sm"
            value={derivationPath}
            onChange={(e) => setDerivationPath(e.target.value)}
            disabled={isLoading}
          />
          <div className="form-text" id="dcr-sender">
            {" "}
            {senderAddress}{" "}
          </div>
        </div>
      </div>
      <div className="row mb-3">
        <label className="col-sm-2 col-form-label col-form-label-sm">To:</label>
        <div className="col-sm-10">
          <input
            type="text"
            className="form-control form-control-sm"
            value={receiverAddress}
            onChange={(e) => setReceiverAddress(e.target.value)}
            disabled={isLoading}
          />
        </div>
      </div>
      <div className="row mb-3">
        <label className="col-sm-2 col-form-label col-form-label-sm">
          Amount:
        </label>
        <div className="col-sm-10">
          <div className="input-group">
            <input
              type="number"
              className="form-control form-control-sm"
              value={transferAmount}
              onChange={(e) => setTransferAmount(e.target.value)}
              step="any"
              disabled={isLoading}
            />
            <span className="input-group-text bg-primary text-white fw-bold">
              DCR
            </span>
          </div>
        </div>
      </div>

      <div className="text-center mt-3">
        {currentStep === "request" && (
          <button
            className="btn btn-primary text-center"
            onClick={handleUIChainSignature}
            disabled={isLoading}
          >
            {" "}
            Request Signature{" "}
          </button>
        )}
        {currentStep === "relay" && (
          <button
            className="btn btn-success text-center"
            onClick={handleRelayTransaction}
            disabled={isLoading}
          >
            {" "}
            Relay Transaction{" "}
          </button>
        )}
      </div>
    </>
  );
}

DecredView.propTypes = {
  props: PropTypes.shape({
    setStatus: PropTypes.func.isRequired,
  }).isRequired,
};
