import React, { useState, useEffect, useRef } from 'react';
import './index.css';
import { isFirebaseConfigured } from '../../firebase/config';
import { useAdmin } from '../../context/AdminContext';
import {
  addPortfolioDoc,
  deletePortfolioDoc,
  deletePortfolioImage,
  loadLocalWithDefaults,
  seedCollectionIfNeeded,
  subscribePortfolioCollection,
  uploadPortfolioImage,
} from '../../firebase/portfolioService';

// Pre-load the existing local certificate images as default data
import staticWebsite      from "../../assets/staticWebsite.png";
import responsiveWebsite  from "../../assets/responsiveWebiste.png";
import flexbox            from "../../assets/flexbox.png";
import dynamicWeb         from "../../assets/dynamicWeb.png";
import javascript         from "../../assets/javascript.png";
import databaseSQL        from "../../assets/databaseSQL.png";
import NodeJs             from "../../assets/NodeJs.png";
import python             from "../../assets/python.png";
import developerFoundations from "../../assets/developerFoundations.png";

const COLLECTION_NAME = "certifications";
const LOCAL_STORAGE_KEY = "my_portfolio_certs";

const CERT_ASSETS = {
  staticWebsite,
  dynamicWeb,
  javascript,
  databaseSQL,
  NodeJs,
  python,
  developerFoundations,
  flexbox,
  responsiveWebsite,
};

const DEFAULT_CERTS_SEED = [
  { name: "Static Website",        assetKey: "staticWebsite",        link: "https://www.ccbp.in/", isAsset: true },
  { name: "Dynamic Web Apps",      assetKey: "dynamicWeb",           link: "https://www.ccbp.in/", isAsset: true },
  { name: "JavaScript Essentials", assetKey: "javascript",           link: "https://www.ccbp.in/", isAsset: true },
  { name: "Database & SQL",        assetKey: "databaseSQL",          link: "https://www.ccbp.in/", isAsset: true },
  { name: "Node.js",               assetKey: "NodeJs",               link: "https://www.ccbp.in/", isAsset: true },
  { name: "Python",                assetKey: "python",               link: "https://www.ccbp.in/", isAsset: true },
  { name: "Developer Foundations", assetKey: "developerFoundations", link: "https://www.ccbp.in/", isAsset: true },
  { name: "Flexbox",               assetKey: "flexbox",              link: "https://www.ccbp.in/", isAsset: true },
  { name: "Responsive Websites",   assetKey: "responsiveWebsite",    link: "https://www.ccbp.in/", isAsset: true },
];

const resolveCertImage = (cert) =>
  cert.assetKey && CERT_ASSETS[cert.assetKey]
    ? CERT_ASSETS[cert.assetKey]
    : cert.image;

const Certifications = () => {
  const SECRET_KEY = process.env.REACT_APP_SECRET_KEY;
  const { isAdmin } = useAdmin();
  const fileInputRef = useRef(null);

  const [certs, setCerts] = useState(() => {
    if (isFirebaseConfigured) return DEFAULT_CERTS_SEED;
    return loadLocalWithDefaults(
      LOCAL_STORAGE_KEY,
      DEFAULT_CERTS_SEED,
      (item) => item.assetKey || item.name
    );
  });

  const [isSaving, setIsSaving] = useState(false);

  // Sync with Firestore in real time when configured; otherwise persist to localStorage
  useEffect(() => {
    if (!isFirebaseConfigured) return;

    seedCollectionIfNeeded(
      COLLECTION_NAME,
      COLLECTION_NAME,
      DEFAULT_CERTS_SEED
    );

    const unsubscribe = subscribePortfolioCollection(
      COLLECTION_NAME,
      (items) => setCerts(items)
    );
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!isFirebaseConfigured) {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(certs));
    }
  }, [certs]);

  const [showAll, setShowAll]       = useState(false);

  // Modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalAction, setModalAction] = useState("");   // "add" | "delete"
  const [activeIndex, setActiveIndex] = useState(null);

  // Auth
  const [enteredKey, setEnteredKey] = useState("");
  const [isAuthorized, setIsAuthorized] = useState(false);

  // Form
  const [certForm, setCertForm] = useState({ name: "", image: "", link: "" });
  const [selectedFile, setSelectedFile] = useState(null);
  const [previewSrc, setPreviewSrc] = useState("");

  // ── Handlers ───────────────────────────────────────────────
  const handleOpenAdd = () => {
    setModalAction("add");
    setIsModalOpen(true);
  };

  const handleOpenDelete = (index) => {
    setModalAction("delete");
    setActiveIndex(index);
    setIsModalOpen(true);
  };

  const handleVerifyKey = (e) => {
    e.preventDefault();
    if (enteredKey === SECRET_KEY) {
      if (modalAction === "delete") {
        executeDelete();
      } else {
        setIsAuthorized(true);
      }
    } else {
      alert("Invalid Secret Key! Access Denied.");
      setEnteredKey("");
    }
  };

  const executeDelete = async () => {
    const target = certs[activeIndex];
    if (isFirebaseConfigured && target?.id) {
      setIsSaving(true);
      try {
        await deletePortfolioDoc(COLLECTION_NAME, target.id);
        await deletePortfolioImage(target.storagePath);
        closeAndReset();
      } catch (err) {
        alert(`Failed to delete certificate: ${err.message}`);
      } finally {
        setIsSaving(false);
      }
      return;
    }
    setCerts(prev => prev.filter((_, i) => i !== activeIndex));
    closeAndReset();
  };

  // Preview uploaded file and keep File reference for Storage upload
  const handleFileChange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setSelectedFile(file);
    const reader = new FileReader();
    reader.onloadend = () => {
      setPreviewSrc(reader.result);
      setCertForm(f => ({ ...f, image: reader.result }));
    };
    reader.readAsDataURL(file);
  };

  const handleFormSubmit = async (e) => {
    e.preventDefault();
    if (!certForm.image && !selectedFile) {
      alert("Please upload a certificate image.");
      return;
    }

    if (isFirebaseConfigured && selectedFile) {
      setIsSaving(true);
      try {
        const { image, storagePath } = await uploadPortfolioImage(
          selectedFile,
          COLLECTION_NAME
        );
        const minOrder = certs.reduce(
          (min, item) => Math.min(min, item.order ?? 0),
          0
        );
        await addPortfolioDoc(COLLECTION_NAME, {
          name: certForm.name.trim() || "Certificate",
          image,
          storagePath,
          link: certForm.link.trim() || "#",
          isAsset: false,
          order: minOrder - 1,
        });
        closeAndReset();
      } catch (err) {
        alert(`Failed to save certificate: ${err.message}`);
      } finally {
        setIsSaving(false);
      }
      return;
    }

    const newCert = {
      name:    certForm.name.trim() || "Certificate",
      image:   certForm.image,
      link:    certForm.link.trim() || "#",
      isAsset: false,
    };
    setCerts(prev => [newCert, ...prev]);
    closeAndReset();
  };

  const closeAndReset = () => {
    setIsModalOpen(false);
    setIsAuthorized(false);
    setModalAction("");
    setEnteredKey("");
    setActiveIndex(null);
    setCertForm({ name: "", image: "", link: "" });
    setSelectedFile(null);
    setPreviewSrc("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const needsKey = !isAuthorized && (modalAction === "add" || modalAction === "delete");
  const visibleCerts = showAll ? certs : certs.slice(0, 6);
  const activeCert = activeIndex !== null ? certs[activeIndex] : null;

  return (
    <section id="works">
      {/* Title row with Add Certificate button (admin only) */}
      <div className="worksTitleRow">
        <h2 className="worksTitle">Certifications</h2>
        {isAdmin && (
          <button className="addCertBtn" onClick={handleOpenAdd} title="Add a certificate">
            + Add Certificate
          </button>
        )}
      </div>

      <span className="worksDesc">
        These certifications reflect my continuous learning and growth in web development.
        From building static and dynamic websites to mastering JavaScript, Node.js, React.js
        and databases, each course has sharpened my skills.
      </span>

      <div className="worksImgs">
        {certs.length === 0 ? (
          <p className="noCertsText">No certifications added yet.</p>
        ) : (
          visibleCerts.map((cert, index) => (
            <div className="certificateContainer" key={cert.id || index}>
              <img
                src={resolveCertImage(cert)}
                alt={cert.name || `certificate-${index}`}
                className="worksImg"
              />
              {isAdmin && (
                <button
                  type="button"
                  className="certDeleteBtn"
                  onClick={() => handleOpenDelete(index)}
                  title={`Delete ${cert.name || "certificate"}`}
                  aria-label={`Delete ${cert.name || "certificate"}`}
                >
                  <svg
                    viewBox="0 0 24 24"
                    width="16"
                    height="16"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <polyline points="3 6 5 6 21 6" />
                    <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                    <path d="M10 11v6" />
                    <path d="M14 11v6" />
                    <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
                  </svg>
                </button>
              )}
              {cert.link && cert.link !== "#" && (
                <a
                  href={cert.link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="linkIcon"
                >
                  🔗
                </a>
              )}
            </div>
          ))
        )}
      </div>

      {certs.length > 6 && (
        <button className="workBtn" onClick={() => setShowAll(p => !p)}>
          {showAll ? "Show less" : "See more"}
        </button>
      )}

      {/* ── MODAL ── */}
      {isModalOpen && (
        <div className="certModalOverlay">
          <div className="certModalContent">
            <button className="certModalCloseBtn" onClick={closeAndReset}>&times;</button>

            {/* Step 1 — Key verification */}
            {needsKey ? (
              <form onSubmit={handleVerifyKey} className="certModalForm">
                <h3>Admin Verification Required</h3>
                <p>
                  Enter your secret key to <strong>{modalAction}</strong>{" "}
                  {modalAction === "delete" && activeCert?.name ? (
                    <><strong>"{activeCert.name}"</strong></>
                  ) : (
                    "this certificate"
                  )}
                  .
                </p>
                <input
                  type="password"
                  placeholder="Secret Key"
                  value={enteredKey}
                  onChange={e => setEnteredKey(e.target.value)}
                  required
                  autoFocus
                  className="certModalInput"
                />
                <button
                  type="submit"
                  className="certModalSubmitBtn"
                  disabled={isSaving}
                >
                  {isSaving && modalAction === "delete"
                    ? "Deleting..."
                    : modalAction === "delete"
                    ? "Confirm Delete"
                    : "Verify Identity"}
                </button>
              </form>
            ) : (
              /* Step 2 — Add certificate form */
              <form onSubmit={handleFormSubmit} className="certModalForm">
                <h3>Add New Certificate</h3>

                <label>Certificate Name <span className="optionalLabel">(optional)</span></label>
                <input
                  type="text"
                  placeholder="e.g. Python for Beginners"
                  value={certForm.name}
                  onChange={e => setCertForm({ ...certForm, name: e.target.value })}
                  className="certModalInput"
                />

                <label>Upload Certificate Image <span className="requiredLabel">*</span></label>
                <div className="fileUploadWrapper">
                  <input
                    type="file"
                    accept="image/*"
                    ref={fileInputRef}
                    onChange={handleFileChange}
                    className="certFileInput"
                    id="certFileInput"
                  />
                  <label htmlFor="certFileInput" className="certFileLabel">
                    📎 Choose Image File
                  </label>
                  {previewSrc && (
                    <img src={previewSrc} alt="Preview" className="certPreviewImg" />
                  )}
                </div>

                <label>Certificate Link <span className="optionalLabel">(optional)</span></label>
                <input
                  type="url"
                  placeholder="https://example.com/your-cert"
                  value={certForm.link}
                  onChange={e => setCertForm({ ...certForm, link: e.target.value })}
                  className="certModalInput"
                />

                <button type="submit" className="certModalSubmitBtn" disabled={isSaving}>
                  {isSaving ? "Uploading..." : "Add Certificate"}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </section>
  );
};

export default Certifications;
