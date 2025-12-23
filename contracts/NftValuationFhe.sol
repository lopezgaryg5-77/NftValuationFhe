pragma solidity ^0.8.24;

import { FHE, euint32, externalEuint32 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract NftValuationFhe is ZamaEthereumConfig {
    
    struct AppraisalData {
        string nftId;                    
        euint32 encryptedAppraisal;        
        uint256 marketIndex;          
        uint256 sentimentScore;          
        string appraisalReport;            
        address appraiser;               
        uint256 timestamp;             
        uint32 decryptedAppraisal; 
        bool isVerified; 
    }
    

    mapping(string => AppraisalData) public appraisalData;
    
    string[] public nftIds;
    
    event AppraisalDataCreated(string indexed nftId, address indexed appraiser);
    event DecryptionVerified(string indexed nftId, uint32 decryptedAppraisal);
    
    constructor() ZamaEthereumConfig() {
    }
    
    function createAppraisalData(
        string calldata nftId,
        string calldata tokenId,
        externalEuint32 encryptedAppraisal,
        bytes calldata inputProof,
        uint256 marketIndex,
        uint256 sentimentScore,
        string calldata appraisalReport
    ) external {
        require(bytes(appraisalData[nftId].nftId).length == 0, "Appraisal data already exists");
        
        require(FHE.isInitialized(FHE.fromExternal(encryptedAppraisal, inputProof)), "Invalid encrypted input");
        
        appraisalData[nftId] = AppraisalData({
            nftId: tokenId,
            encryptedAppraisal: FHE.fromExternal(encryptedAppraisal, inputProof),
            marketIndex: marketIndex,
            sentimentScore: sentimentScore,
            appraisalReport: appraisalReport,
            appraiser: msg.sender,
            timestamp: block.timestamp,
            decryptedAppraisal: 0,
            isVerified: false
        });
        
        FHE.allowThis(appraisalData[nftId].encryptedAppraisal);
        
        FHE.makePubliclyDecryptable(appraisalData[nftId].encryptedAppraisal);
        
        nftIds.push(nftId);
        
        emit AppraisalDataCreated(nftId, msg.sender);
    }
    
    function verifyDecryption(
        string calldata nftId, 
        bytes memory abiEncodedClearValue,
        bytes memory decryptionProof
    ) external {
        require(bytes(appraisalData[nftId].nftId).length > 0, "Appraisal data does not exist");
        require(!appraisalData[nftId].isVerified, "Data already verified");
        
        bytes32[] memory cts = new bytes32[](1);
        cts[0] = FHE.toBytes32(appraisalData[nftId].encryptedAppraisal);
        
        FHE.checkSignatures(cts, abiEncodedClearValue, decryptionProof);
        
        uint32 decodedValue = abi.decode(abiEncodedClearValue, (uint32));
        
        appraisalData[nftId].decryptedAppraisal = decodedValue;
        appraisalData[nftId].isVerified = true;
        
        emit DecryptionVerified(nftId, decodedValue);
    }
    
    function getEncryptedAppraisal(string calldata nftId) external view returns (euint32) {
        require(bytes(appraisalData[nftId].nftId).length > 0, "Appraisal data does not exist");
        return appraisalData[nftId].encryptedAppraisal;
    }
    
    function getAppraisalData(string calldata nftId) external view returns (
        string memory tokenId,
        uint256 marketIndex,
        uint256 sentimentScore,
        string memory appraisalReport,
        address appraiser,
        uint256 timestamp,
        bool isVerified,
        uint32 decryptedAppraisal
    ) {
        require(bytes(appraisalData[nftId].nftId).length > 0, "Appraisal data does not exist");
        AppraisalData storage data = appraisalData[nftId];
        
        return (
            data.nftId,
            data.marketIndex,
            data.sentimentScore,
            data.appraisalReport,
            data.appraiser,
            data.timestamp,
            data.isVerified,
            data.decryptedAppraisal
        );
    }
    
    function getAllNftIds() external view returns (string[] memory) {
        return nftIds;
    }
    
    function isAvailable() public pure returns (bool) {
        return true;
    }
}