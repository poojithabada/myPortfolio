import React, { useState, useEffect, useRef, useCallback } from 'react';
import './index.css';
import emailjs from '@emailjs/browser';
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

// Default hardcoded achievement images (from local assets)
import Teachingassistant from "../../assets/Teachingassistant.png";
import genAI             from "../../assets/genAI.png";
import DAWorkshop        from "../../assets/DAWorkshop.png";
import cyberSecurity     from "../../assets/cyberSecurity.png";

const COLLECTION_NAME = "achievements";
const LOCAL_STORAGE_KEY = "my_portfolio_achievements";

const ACH_ASSETS = {
  Teachingassistant,
  genAI,
  DAWorkshop,
  cyberSecurity,
};

const DEFAULT_ACHIEVEMENTS_SEED = [
  { name: "Teaching Assistant – NxtWave", assetKey: "Teachingassistant", link: "https://www.ccbp.in/", isAsset: true },
  { name: "Gen AI Workshop",              assetKey: "genAI",             link: "https://www.ccbp.in/", isAsset: true },
  { name: "Data Analytics Workshop",      assetKey: "DAWorkshop",        link: "https://www.ccbp.in/", isAsset: true },
  { name: "Cyber Security Workshop",      assetKey: "cyberSecurity",     link: "https://www.ccbp.in/", isAsset: true },
];

const resolveAchImage = (item) =>
  item.assetKey && ACH_ASSETS[item.assetKey]
    ? ACH_ASSETS[item.assetKey]
    : item.image;

const Contact = () => {
  const SECRET_KEY   = process.env.REACT_APP_SECRET_KEY;
  const { isAdmin }  = useAdmin();
  const form         = useRef();
  const fileInputRef = useRef(null);

  /* ── Achievements CMS state ─────────────────────────── */
  const [achievements, setAchievements] = useState(() => {
    if (isFirebaseConfigured) return DEFAULT_ACHIEVEMENTS_SEED;
    return loadLocalWithDefaults(
      LOCAL_STORAGE_KEY,
      DEFAULT_ACHIEVEMENTS_SEED,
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
      DEFAULT_ACHIEVEMENTS_SEED
    );

    const unsubscribe = subscribePortfolioCollection(
      COLLECTION_NAME,
      (items) => setAchievements(items)
    );
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!isFirebaseConfigured) {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(achievements));
    }
  }, [achievements]);

  const [showAllAch, setShowAllAch] = useState(false);

  /* ── Achievement modal state ───────────────────────── */
  const [achModalOpen,   setAchModalOpen]   = useState(false);
  const [achModalAction, setAchModalAction] = useState(""); // "add" | "delete"
  const [achActiveIdx,   setAchActiveIdx]   = useState(null);
  const [achKey,         setAchKey]         = useState("");
  const [achAuthorized,  setAchAuthorized]  = useState(false);
  const [achForm,        setAchForm]        = useState({ name: "", image: "", link: "" });
  const [selectedFile,   setSelectedFile]   = useState(null);
  const [achPreview,     setAchPreview]     = useState("");

  /* ── Contact form ──────────────────────────────────── */
  const sendEmail = (e) => {
    e.preventDefault();
    emailjs
      .sendForm('service_2lxuxc7', 'template_pqe0ty5', form.current, '3Iplcq3z5Z8i6mTLX')
      .then(() => { alert('Email sent successfully!'); e.target.reset(); })
      .catch((err) => { alert(`Email failed: ${err.text || err.message}`); });
  };

  /* ── Achievement handlers ──────────────────────────── */
  const openAddAch = () => { setAchModalAction("add"); setAchModalOpen(true); };

  const openDeleteAch = (index) => {
    setAchModalAction("delete");
    setAchActiveIdx(index);
    setAchModalOpen(true);
  };

  const verifyAchKey = (e) => {
    e.preventDefault();
    if (achKey === SECRET_KEY) {
      achModalAction === "delete" ? executeDeleteAch() : setAchAuthorized(true);
    } else {
      alert("Invalid Secret Key! Access Denied.");
      setAchKey("");
    }
  };

  const executeDeleteAch = async () => {
    const target = achievements[achActiveIdx];
    if (isFirebaseConfigured && target?.id) {
      setIsSaving(true);
      try {
        await deletePortfolioDoc(COLLECTION_NAME, target.id);
        await deletePortfolioImage(target.storagePath);
        closeAchModal();
      } catch (err) {
        alert(`Failed to delete achievement: ${err.message}`);
      } finally {
        setIsSaving(false);
      }
      return;
    }
    setAchievements(prev => prev.filter((_, i) => i !== achActiveIdx));
    closeAchModal();
  };

  const handleAchFile = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setSelectedFile(file);
    const reader = new FileReader();
    reader.onloadend = () => {
      setAchPreview(reader.result);
      setAchForm(f => ({ ...f, image: reader.result }));
    };
    reader.readAsDataURL(file);
  };

  const submitAch = async (e) => {
    e.preventDefault();
    if (!achForm.image && !selectedFile) { alert("Please upload an image."); return; }

    if (isFirebaseConfigured && selectedFile) {
      setIsSaving(true);
      try {
        const { image, storagePath } = await uploadPortfolioImage(
          selectedFile,
          COLLECTION_NAME
        );
        const minOrder = achievements.reduce(
          (min, item) => Math.min(min, item.order ?? 0),
          0
        );
        await addPortfolioDoc(COLLECTION_NAME, {
          name: achForm.name.trim() || "Achievement",
          image,
          storagePath,
          link: achForm.link.trim() || "#",
          isAsset: false,
          order: minOrder - 1,
        });
        closeAchModal();
      } catch (err) {
        alert(`Failed to save achievement: ${err.message}`);
      } finally {
        setIsSaving(false);
      }
      return;
    }

    setAchievements(prev => [{
      name:    achForm.name.trim() || "Achievement",
      image:   achForm.image,
      link:    achForm.link.trim() || "#",
      isAsset: false,
    }, ...prev]);
    closeAchModal();
  };

  const closeAchModal = useCallback(() => {
    setAchModalOpen(false);
    setAchAuthorized(false);
    setAchModalAction("");
    setAchKey("");
    setAchActiveIdx(null);
    setAchForm({ name: "", image: "", link: "" });
    setSelectedFile(null);
    setAchPreview("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  }, []);

  const achNeedsKey = !achAuthorized && (achModalAction === "add" || achModalAction === "delete");
  const visibleAch  = showAllAch ? achievements : achievements.slice(0, 4);
  const activeAch   = achActiveIdx !== null ? achievements[achActiveIdx] : null;

  /* ── Render ───────────────────────────────────────── */
  return (
    <section id="contactPage">

      {/* ── MY ACHIEVEMENTS ── */}
      <div className="experience">
        <div className="achTitleRow">
          <h1 className="ContactPageTitle">
            My Achievement
            <span className="achHeadingLastCharWrap">
              s
              {isAdmin && (
                <button className="addAchBtn" onClick={openAddAch} title="Add an achievement">
                  + Add Achievement
                </button>
              )}
            </span>
          </h1>
        </div>
        <p className="contactPageDesc">
          I attended hands-on workshops on Generative AI, Data Analytics, and Cyber Security,
          gaining practical skills by building real-time applications. I also served as a
          Teaching Assistant at NxtWave, mentoring students and supporting their technical
          learning journey.
        </p>

        <div className="experienceImgs">
          {achievements.length === 0 ? (
            <p className="noAchText">No achievements added yet.</p>
          ) : (
            visibleAch.map((item, index) => (
              <div className="experienceContainer" key={item.id || index}>
                <img src={resolveAchImage(item)} alt={item.name || `achievement-${index}`} className="experienceImg" />
                {isAdmin && (
                  <button
                    type="button"
                    className="achDeleteBtn"
                    onClick={() => openDeleteAch(index)}
                    title={`Delete ${item.name || "achievement"}`}
                    aria-label={`Delete ${item.name || "achievement"}`}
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
                {item.link && item.link !== "#" && (
                  <a href={item.link} target="_blank" rel="noopener noreferrer" className="experienceLinkIcon">
                    🔗
                  </a>
                )}
              </div>
            ))
          )}
        </div>

        {achievements.length > 4 && (
          <button className="achMoreBtn" onClick={() => setShowAllAch(p => !p)}>
            {showAllAch ? "Show Less" : "See More"}
          </button>
        )}
      </div>

      {/* ── CONTACT FORM ── */}
      <div id="contact">
        <h1 className="ContactPageTitle">Contact Me</h1>
        <span className="contactDesc">Please fill out the form to discuss any work opportunities.</span>
        <form className="contactForm" ref={form} onSubmit={sendEmail}>
          <input className="name" placeholder="Your Name"    type="text"  name="your_name"  required />
          <input className="email" placeholder="Your Email"  type="email" name="your_email" required />
          <textarea name="message" placeholder="Your Message" className="msg" rows="5" required></textarea>
          <button type="submit" className="submit">Submit</button>
          <div className="links">
            <div className="social-icons">
              <a href="https://www.linkedin.com/in/poojithabada" target="_blank" rel="noopener noreferrer">
                <i className="fab fa-linkedin fa-2x"></i>
              </a>
              <a href="https://github.com/poojithabada" target="_blank" rel="noopener noreferrer">
                <i className="fab fa-github fa-2x"></i>
              </a>
              <a href="https://www.instagram.com/poojitha_bada_16" target="_blank" rel="noopener noreferrer">
                <i className="fab fa-instagram fa-2x"></i>
              </a>
              <a href="https://twitter.com/poojithabada" target="_blank" rel="noopener noreferrer">
                <i className="fab fa-twitter fa-2x"></i>
              </a>
            </div>
          </div>
        </form>
      </div>

      {/* ── ACHIEVEMENT MODAL ── */}
      {achModalOpen && (
        <div className="achModalOverlay">
          <div className="achModalContent">
            <button className="achModalCloseBtn" onClick={closeAchModal}>&times;</button>

            {achNeedsKey ? (
              <form onSubmit={verifyAchKey} className="achModalForm">
                <h3>Admin Verification Required</h3>
                <p>
                  Enter your secret key to <strong>{achModalAction}</strong>{" "}
                  {achModalAction === "delete" && activeAch?.name ? (
                    <><strong>"{activeAch.name}"</strong></>
                  ) : (
                    "this achievement"
                  )}
                  .
                </p>
                <input
                  type="password"
                  placeholder="Secret Key"
                  value={achKey}
                  onChange={e => setAchKey(e.target.value)}
                  required
                  autoFocus
                  className="achModalInput"
                />
                <button
                  type="submit"
                  className="achModalSubmitBtn"
                  disabled={isSaving}
                >
                  {isSaving && achModalAction === "delete"
                    ? "Deleting..."
                    : achModalAction === "delete"
                    ? "Confirm Delete"
                    : "Verify Identity"}
                </button>
              </form>
            ) : (
              <form onSubmit={submitAch} className="achModalForm">
                <h3>Add New Achievement</h3>

                <label>Achievement Name <span className="achOptional">(optional)</span></label>
                <input
                  type="text"
                  placeholder="e.g. Gen AI Workshop"
                  value={achForm.name}
                  onChange={e => setAchForm({ ...achForm, name: e.target.value })}
                  className="achModalInput"
                />

                <label>Upload Image <span style={{ color: "#e74c3c" }}>*</span></label>
                <div className="achFileWrapper">
                  <input
                    type="file"
                    accept="image/*"
                    ref={fileInputRef}
                    onChange={handleAchFile}
                    className="achFileInput"
                    id="achFileInput"
                  />
                  <label htmlFor="achFileInput" className="achFileLabel">
                    📎 Choose Image File
                  </label>
                  {achPreview && (
                    <img src={achPreview} alt="Preview" className="achPreviewImg" />
                  )}
                </div>

                <label>Link URL <span className="achOptional">(optional)</span></label>
                <input
                  type="url"
                  placeholder="https://example.com/achievement"
                  value={achForm.link}
                  onChange={e => setAchForm({ ...achForm, link: e.target.value })}
                  className="achModalInput"
                />

                <button type="submit" className="achModalSubmitBtn" disabled={isSaving}>
                  {isSaving ? "Uploading..." : "Add Achievement"}
                </button>
              </form>
            )}
          </div>
        </div>
      )}

    </section>
  );
};

export default Contact;
