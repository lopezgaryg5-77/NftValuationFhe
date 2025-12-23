import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useEffect, useState } from "react";
import { getContractReadOnly, getContractWithSigner } from "./components/useContract";
import "./App.css";
import { useAccount } from 'wagmi';
import { useFhevm, useEncrypt, useDecrypt } from '../fhevm-sdk/src';

interface NFTValuationData {
  id: string;
  name: string;
  encryptedValue: string;
  publicValue1: number;
  publicValue2: number;
  description: string;
  timestamp: number;
  creator: string;
  isVerified: boolean;
  decryptedValue: number;
}

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const [loading, setLoading] = useState(true);
  const [valuations, setValuations] = useState<NFTValuationData[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingValuation, setCreatingValuation] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ 
    visible: false, 
    status: "pending" as const, 
    message: "" 
  });
  const [newValuationData, setNewValuationData] = useState({ name: "", valuation: "", marketScore: "", rarity: "", description: "" });
  const [selectedValuation, setSelectedValuation] = useState<NFTValuationData | null>(null);
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [contractAddress, setContractAddress] = useState("");
  const [fhevmInitializing, setFhevmInitializing] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [showUpdateLog, setShowUpdateLog] = useState(false);
  const [showCharts, setShowCharts] = useState(false);

  const { status, initialize, isInitialized } = useFhevm();
  const { encrypt, isEncrypting} = useEncrypt();
  const { verifyDecryption, isDecrypting: fheIsDecrypting } = useDecrypt();

  useEffect(() => {
    const initFhevmAfterConnection = async () => {
      if (!isConnected) {
        return;
      }
      
      if (isInitialized) {
        return;
      }
      
      if (fhevmInitializing) {
        return;
      }
      
      try {
        setFhevmInitializing(true);
        await initialize();
      } catch (error) {
        console.error('Failed to initialize FHEVM:', error);
        setTransactionStatus({ 
          visible: true, 
          status: "error", 
          message: "FHEVM initialization failed." 
        });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      } finally {
        setFhevmInitializing(false);
      }
    };

    initFhevmAfterConnection();
  }, [isConnected, isInitialized, initialize, fhevmInitializing]);

  useEffect(() => {
    const loadDataAndContract = async () => {
      try {
        await loadData();
        if (isConnected) {
          const contract = await getContractReadOnly();
          if (contract) setContractAddress(await contract.getAddress());
        }
      } catch (error) {
        console.error('Failed to load data:', error);
      } finally {
        setLoading(false);
      }
    };

    loadDataAndContract();
  }, [isConnected]);

  const loadData = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) {
        console.warn('No contract available');
        setValuations([]);
        return;
      }
      
      const businessIds = await contract.getAllBusinessIds();
      const valuationsList: NFTValuationData[] = [];
      
      for (const businessId of businessIds) {
        try {
          const businessData = await contract.getBusinessData(businessId);
          valuationsList.push({
            id: businessId,
            name: businessData.name,
            encryptedValue: "FHE-ENCRYPTED",
            publicValue1: Number(businessData.publicValue1) || 0,
            publicValue2: Number(businessData.publicValue2) || 0,
            description: businessData.description,
            timestamp: Number(businessData.timestamp),
            creator: businessData.creator,
            isVerified: businessData.isVerified,
            decryptedValue: Number(businessData.decryptedValue) || 0
          });
        } catch (e) {
          console.error('Error loading business data:', e);
        }
      }
      
      setValuations(valuationsList);
    } catch (e) {
      console.error('Failed to load data from blockchain:', e);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Failed to load data" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      setValuations([]);
    } finally { 
      setIsRefreshing(false); 
    }
  };

  const handleCreateClick = () => {
    if (!isConnected) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to create" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    if (!isInitialized || fhevmInitializing) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM initializing" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setShowCreateModal(true);
  };

  const createValuation = async () => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setCreatingValuation(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Creating valuation with FHE..." });
    
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("Failed to get contract");
      
      const valuationValue = parseInt(newValuationData.valuation) || 0;
      const businessId = `nft-${Date.now()}`;
      
      const encryptedResult = await encrypt(contractAddress, address, valuationValue);
      
      const tx = await contract.createBusinessData(
        businessId,
        newValuationData.name,
        encryptedResult.encryptedData,
        encryptedResult.proof,
        parseInt(newValuationData.marketScore) || 0,
        parseInt(newValuationData.rarity) || 0,
        newValuationData.description
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Waiting for confirmation..." });
      await tx.wait();
      
      setTransactionStatus({ visible: true, status: "success", message: "Valuation created!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      await loadData();
      setShowCreateModal(false);
      setNewValuationData({ name: "", valuation: "", marketScore: "", rarity: "", description: "" });
    } catch (e: any) {
      const errorMessage = e.message?.includes("user rejected transaction") 
        ? "Transaction rejected" 
        : "Submission failed";
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setCreatingValuation(false); 
    }
  };

  const handleDecryptClick = async (businessId: string) => {
    if (!isConnected) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to decrypt" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    
    return await decryptData(businessId);
  };

  const decryptData = async (businessId: string): Promise<number | null> => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
    
    setIsDecrypting(true);
    try {
      const contractRead = await getContractReadOnly();
      if (!contractRead) return null;
      
      const businessData = await contractRead.getBusinessData(businessId);
      if (businessData.isVerified) {
        const storedValue = Number(businessData.decryptedValue) || 0;
        
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        
        return storedValue;
      }
      
      const contractWrite = await getContractWithSigner();
      if (!contractWrite) return null;
      
      const encryptedValueHandle = await contractRead.getEncryptedValue(businessId);
      
      const result = await verifyDecryption(
        [encryptedValueHandle],
        contractAddress,
        (abiEncodedClearValues: string, decryptionProof: string) => 
          contractWrite.verifyDecryption(businessId, abiEncodedClearValues, decryptionProof)
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Verifying decryption..." });
      
      const clearValue = result.decryptionResult.clearValues[encryptedValueHandle];
      
      await loadData();
      
      setTransactionStatus({ visible: true, status: "success", message: "Decryption verified!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      return Number(clearValue);
      
    } catch (e: any) { 
      if (e.message?.includes("Data already verified")) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        
        await loadData();
        return null;
      }
      
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Decryption failed" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    } finally { 
      setIsDecrypting(false); 
    }
  };

  const handleIsAvailable = async () => {
    try {
      const contract = await getContractReadOnly();
      if (!contract) return;
      
      const result = await contract.isAvailable();
      if (result) {
        setTransactionStatus({ visible: true, status: "success", message: "Contract is available" });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
      }
    } catch (error) {
      setTransactionStatus({ visible: true, status: "error", message: "Contract call failed" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    }
  };

  const filteredValuations = valuations.filter(v =>
    v.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    v.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
    v.id.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const totalValuations = valuations.length;
  const verifiedValuations = valuations.filter(v => v.isVerified).length;
  const avgMarketScore = valuations.length > 0 
    ? valuations.reduce((sum, v) => sum + v.publicValue1, 0) / valuations.length 
    : 0;
  const totalValue = valuations.reduce((sum, v) => sum + (v.decryptedValue || 0), 0);

  if (loading) return (
    <div className="loading-screen">
      <div className="metal-spinner"></div>
      <p>Loading FHE Engine...</p>
    </div>
  );

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="logo">
          <h1>NFT FHE Valuation</h1>
        </div>
        
        <div className="header-actions">
          <button 
            onClick={handleIsAvailable} 
            className="check-btn"
          >
            Check Contract
          </button>
          <button 
            onClick={handleCreateClick} 
            className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
            title={!isConnected ? "Connect wallet" : !isInitialized ? "FHEVM initializing" : ""}
          >
            + New Valuation
          </button>
          <div className="wallet-connect-wrapper">
            <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
          </div>
        </div>
      </header>
      
      <div className="main-content-container">
        <div className="dashboard-section">
          <div className="dashboard-grid">
            <div className="panel metal-panel">
              <h3>Total NFTs</h3>
              <div className="stat-value">{totalValuations}</div>
            </div>
            
            <div className="panel metal-panel">
              <h3>FHE Verified</h3>
              <div className="stat-value">{verifiedValuations}</div>
            </div>
            
            <div className="panel metal-panel">
              <h3>Avg Market Score</h3>
              <div className="stat-value">{avgMarketScore.toFixed(1)}/10</div>
            </div>
            
            <div className="panel metal-panel">
              <h3>Total Value</h3>
              <div className="stat-value">{totalValue} ETH</div>
            </div>
          </div>
          
          <div className="dashboard-actions">
            <button onClick={() => setShowCharts(!showCharts)} className="action-btn">
              {showCharts ? "Hide Charts" : "Show Charts"}
            </button>
            <button onClick={() => setShowUpdateLog(!showUpdateLog)} className="action-btn">
              Update Log
            </button>
          </div>
          
          {showCharts && (
            <div className="charts-section">
              <div className="chart-container">
                <h3>Market Score Distribution</h3>
                <div className="chart-bar">
                  {[1,2,3,4,5,6,7,8,9,10].map(score => {
                    const count = valuations.filter(v => Math.round(v.publicValue1) === score).length;
                    const height = (count / valuations.length) * 100 || 0;
                    return (
                      <div key={score} className="bar-column">
                        <div className="bar-fill" style={{ height: `${height}%` }}></div>
                        <div className="bar-label">{score}</div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
          
          {showUpdateLog && (
            <div className="update-log">
              <h3>System Updates</h3>
              <div className="log-entries">
                <div className="log-entry">
                  <div className="log-date">2024-01-15</div>
                  <div className="log-text">FHE integration completed</div>
                </div>
                <div className="log-entry">
                  <div className="log-date">2024-01-10</div>
                  <div className="log-text">Added real-time valuation updates</div>
                </div>
                <div className="log-entry">
                  <div className="log-date">2024-01-05</div>
                  <div className="log-text">Enhanced encryption protocols</div>
                </div>
                <div className="log-entry">
                  <div className="log-date">2024-01-01</div>
                  <div className="log-text">Initial platform launch</div>
                </div>
              </div>
            </div>
          )}
        </div>
        
        <div className="valuations-section">
          <div className="section-header">
            <h2>NFT Valuations</h2>
            <div className="search-bar">
              <input
                type="text"
                placeholder="Search NFTs..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="search-input"
              />
            </div>
            <div className="header-actions">
              <button 
                onClick={loadData} 
                className="refresh-btn" 
                disabled={isRefreshing}
              >
                {isRefreshing ? "Refreshing..." : "Refresh"}
              </button>
            </div>
          </div>
          
          <div className="valuations-list">
            {filteredValuations.length === 0 ? (
              <div className="no-valuations">
                <p>No NFT valuations found</p>
                <button 
                  className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
                  onClick={handleCreateClick}
                  title={!isConnected ? "Connect wallet to create" : !isInitialized ? "FHEVM initializing" : ""}
                >
                  {!isConnected ? "Connect Wallet" : "Create First Valuation"}
                </button>
              </div>
            ) : filteredValuations.map((valuation, index) => (
              <div 
                className={`valuation-item ${selectedValuation?.id === valuation.id ? "selected" : ""} ${valuation.isVerified ? "verified" : ""}`} 
                key={index}
                onClick={() => setSelectedValuation(valuation)}
              >
                <div className="valuation-title">{valuation.name}</div>
                <div className="valuation-meta">
                  <span>Market: {valuation.publicValue1}/10</span>
                  <span>Rarity: {valuation.publicValue2}/10</span>
                  <span>{new Date(valuation.timestamp * 1000).toLocaleDateString()}</span>
                </div>
                <div className="valuation-status">
                  Status: {valuation.isVerified ? "✅ FHE Verified" : "🔒 Encrypted"}
                  {valuation.isVerified && valuation.decryptedValue && (
                    <span className="verified-value">Value: {valuation.decryptedValue} ETH</span>
                  )}
                </div>
                <div className="valuation-creator">Creator: {valuation.creator.substring(0, 6)}...{valuation.creator.substring(38)}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
      
      {showCreateModal && (
        <ModalCreateValuation 
          onSubmit={createValuation} 
          onClose={() => setShowCreateModal(false)} 
          creating={creatingValuation} 
          valuationData={newValuationData} 
          setValuationData={setNewValuationData}
          isEncrypting={isEncrypting}
        />
      )}
      
      {selectedValuation && (
        <ValuationDetailModal 
          valuation={selectedValuation} 
          onClose={() => { 
            setSelectedValuation(null);
          }} 
          isDecrypting={isDecrypting || fheIsDecrypting} 
          decryptData={() => handleDecryptClick(selectedValuation.id)}
          isConnected={isConnected}
          isFhevmInitialized={isInitialized && !fhevmInitializing}
        />
      )}
      
      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="metal-spinner"></div>}
              {transactionStatus.status === "success" && <div className="success-icon">✓</div>}
              {transactionStatus.status === "error" && <div className="error-icon">✗</div>}
            </div>
            <div className="transaction-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}
    </div>
  );
};

const ModalCreateValuation: React.FC<{
  onSubmit: () => void; 
  onClose: () => void; 
  creating: boolean;
  valuationData: any;
  setValuationData: (data: any) => void;
  isEncrypting: boolean;
}> = ({ onSubmit, onClose, creating, valuationData, setValuationData, isEncrypting }) => {
  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    if (name === 'valuation' || name === 'marketScore' || name === 'rarity') {
      const intValue = value.replace(/[^\d]/g, '');
      setValuationData({ ...valuationData, [name]: intValue });
    } else {
      setValuationData({ ...valuationData, [name]: value });
    }
  };

  return (
    <div className="modal-overlay">
      <div className="create-valuation-modal">
        <div className="modal-header">
          <h2>New NFT Valuation</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        
        <div className="modal-body">
          <div className="fhe-notice">
            <strong>FHE Encryption</strong>
            <p>Valuation will be encrypted with FHE (Integer only)</p>
          </div>
          
          <div className="form-group">
            <label>NFT Name *</label>
            <input 
              type="text" 
              name="name" 
              value={valuationData.name} 
              onChange={handleChange} 
              placeholder="Enter NFT name..." 
            />
          </div>
          
          <div className="form-group">
            <label>Valuation (ETH) *</label>
            <input 
              type="number" 
              name="valuation" 
              value={valuationData.valuation} 
              onChange={handleChange} 
              placeholder="Enter valuation..." 
              step="1"
              min="0"
            />
            <div className="data-type-label">FHE Encrypted Integer</div>
          </div>
          
          <div className="form-row">
            <div className="form-group">
              <label>Market Score (1-10)</label>
              <input 
                type="number" 
                min="1" 
                max="10" 
                name="marketScore" 
                value={valuationData.marketScore} 
                onChange={handleChange} 
                placeholder="1-10" 
              />
            </div>
            
            <div className="form-group">
              <label>Rarity Score (1-10)</label>
              <input 
                type="number" 
                min="1" 
                max="10" 
                name="rarity" 
                value={valuationData.rarity} 
                onChange={handleChange} 
                placeholder="1-10" 
              />
            </div>
          </div>
          
          <div className="form-group">
            <label>Description</label>
            <textarea 
              name="description" 
              value={valuationData.description} 
              onChange={handleChange} 
              placeholder="Enter description..." 
              rows={3}
            />
          </div>
        </div>
        
        <div className="modal-footer">
          <button onClick={onClose} className="cancel-btn">Cancel</button>
          <button 
            onClick={onSubmit} 
            disabled={creating || isEncrypting || !valuationData.name || !valuationData.valuation} 
            className="submit-btn"
          >
            {creating || isEncrypting ? "Encrypting..." : "Create Valuation"}
          </button>
        </div>
      </div>
    </div>
  );
};

const ValuationDetailModal: React.FC<{
  valuation: NFTValuationData;
  onClose: () => void;
  isDecrypting: boolean;
  decryptData: () => Promise<number | null>;
  isConnected: boolean;
  isFhevmInitialized: boolean;
}> = ({ valuation, onClose, isDecrypting, decryptData, isConnected, isFhevmInitialized }) => {
  const [decryptedValue, setDecryptedValue] = useState<number | null>(null);

  const handleDecrypt = async () => {
    if (!isConnected) {
      return;
    }
    
    if (!isFhevmInitialized) {
      return;
    }
    
    if (valuation.isVerified) {
      setDecryptedValue(valuation.decryptedValue);
      return;
    }
    
    const decrypted = await decryptData();
    if (decrypted !== null) {
      setDecryptedValue(decrypted);
    }
  };

  return (
    <div className="modal-overlay">
      <div className="valuation-detail-modal">
        <div className="modal-header">
          <h2>NFT Valuation Details</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        
        <div className="modal-body">
          <div className="valuation-info">
            <div className="info-item">
              <span>NFT Name:</span>
              <strong>{valuation.name}</strong>
            </div>
            <div className="info-item">
              <span>Creator:</span>
              <strong>{valuation.creator.substring(0, 6)}...{valuation.creator.substring(38)}</strong>
            </div>
            <div className="info-item">
              <span>Date:</span>
              <strong>{new Date(valuation.timestamp * 1000).toLocaleDateString()}</strong>
            </div>
            <div className="info-item">
              <span>Market Score:</span>
              <strong>{valuation.publicValue1}/10</strong>
            </div>
            <div className="info-item">
              <span>Rarity Score:</span>
              <strong>{valuation.publicValue2}/10</strong>
            </div>
          </div>
          
          <div className="data-section">
            <h3>Encrypted Valuation</h3>
            
            <div className="data-row">
              <div className="data-label">FHE Value:</div>
              <div className="data-value">
                {valuation.isVerified ? 
                  `${valuation.decryptedValue} ETH (Verified)` : 
                  decryptedValue !== null ? 
                  `${decryptedValue} ETH (Decrypted)` : 
                  "🔒 FHE Encrypted"
                }
              </div>
              {!isConnected ? (
                <button 
                  className="decrypt-btn disabled"
                  title="Connect wallet to decrypt"
                >
                  🔐 Connect to Decrypt
                </button>
              ) : !isFhevmInitialized ? (
                <button 
                  className="decrypt-btn disabled"
                  title="FHEVM initializing"
                >
                  ⏳ Initializing
                </button>
              ) : (
                <button 
                  className={`decrypt-btn ${(valuation.isVerified || decryptedValue !== null) ? 'decrypted' : ''}`}
                  onClick={handleDecrypt} 
                  disabled={isDecrypting}
                >
                  {isDecrypting ? (
                    "🔓 Decrypting..."
                  ) : valuation.isVerified ? (
                    "✅ Verified"
                  ) : decryptedValue !== null ? (
                    "🔄 Re-verify"
                  ) : (
                    "🔓 Decrypt Value"
                  )}
                </button>
              )}
            </div>
            
            <div className="fhe-info">
              <div className="fhe-icon">🔐</div>
              <div>
                <strong>FHE Decryption Process</strong>
                <p>Data encrypted on-chain. Click to perform offline decryption and on-chain verification.</p>
              </div>
            </div>
          </div>
          
          <div className="description-section">
            <h3>Description</h3>
            <p>{valuation.description}</p>
          </div>
        </div>
        
        <div className="modal-footer">
          <button onClick={onClose} className="close-btn">Close</button>
          {!valuation.isVerified && isConnected && isFhevmInitialized && (
            <button 
              onClick={handleDecrypt} 
              disabled={isDecrypting}
              className="verify-btn"
            >
              {isDecrypting ? "Verifying..." : "Verify on-chain"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default App;