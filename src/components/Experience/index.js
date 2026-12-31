import React, { useState, useEffect } from "react";
import "./index.css";
import { isFirebaseConfigured } from "../../firebase/config";
import { useAdmin } from "../../context/AdminContext";
import {
  addPortfolioDoc,
  deletePortfolioDoc,
  loadLocalWithDefaults,
  seedCollectionIfNeeded,
  subscribePortfolioCollection,
  updatePortfolioDoc,
} from "../../firebase/portfolioService";

const COLLECTION_NAME = "experiences";
const LOCAL_STORAGE_KEY = "my_portfolio_experience";

const DEFAULT_EXPERIENCES = [
  {
    company: "Ascentium",
    role: "Software Development Engineer",
    duration: "July 27, 2026 – July 26, 2027",
    location: "Mumbai, India",
    type: "Internship",
    description:
      "Working on cutting-edge AI-powered solutions to solve real-world business challenges by leveraging modern software engineering and artificial intelligence technologies. Collaborating with cross-functional teams to design, develop, and deploy scalable applications while contributing to the development of intelligent, high-performance systems. Continuously expanding expertise in AI, backend development, cloud technologies, and software engineering best practices.",
    tech: ["React.js", "Node.js", "Python", "AI/ML", "Cloud Technologies"],
  },
  {
    company: "NxtWave",
    role: "Teaching Assistant",
    duration: "Oct 2023 – Mar 2024",
    location: "Remote",
    type: "Teaching Assistant",
    description:
      "Supported students in learning Full Stack Development by resolving 300+ technical doubts, explaining programming concepts, debugging code, and providing guidance on practical assignments and hands-on projects. Helped students improve their coding skills, problem-solving abilities, and understanding of core web development technologies.",
    tech: ["HTML", "CSS", "JavaScript", "React.js", "Node.js"],
  },
];

const Experience = () => {
  const SECRET_KEY = process.env.REACT_APP_SECRET_KEY;
  const { isAdmin } = useAdmin();

  const [experiences, setExperiences] = useState(() => {
    if (isFirebaseConfigured) return DEFAULT_EXPERIENCES;
    return loadLocalWithDefaults(
      LOCAL_STORAGE_KEY,
      DEFAULT_EXPERIENCES,
      (item) => `${item.company}::${item.role}`
    );
  });

  const [isSaving, setIsSaving] = useState(false);

  // Sync with Firestore in real time when configured; otherwise persist to localStorage
  useEffect(() => {
    if (!isFirebaseConfigured) return;

    seedCollectionIfNeeded(
      COLLECTION_NAME,
      COLLECTION_NAME,
      DEFAULT_EXPERIENCES
    );

    const unsubscribe = subscribePortfolioCollection(
      COLLECTION_NAME,
      (items) => setExperiences(items)
    );
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!isFirebaseConfigured) {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(experiences));
    }
  }, [experiences]);

  // Modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalAction, setModalAction] = useState("");
  const [activeIndex, setActiveIndex] = useState(null);

  // Auth state
  const [enteredKey, setEnteredKey] = useState("");
  const [isAuthorized, setIsAuthorized] = useState(false);

  // Employment type options
  const EMP_TYPES = ["Internship", "Teaching Assistant", "Full-time", "Part-time", "Contract"];

  // Form state
  const [expForm, setExpForm] = useState({
    company: "",
    role: "",
    duration: "",
    location: "",
    type: "Internship",
    description: "",
    tech: "",
  });

  // ── Handlers ───────────────────────────────────────────────────────
  const handleOpenAdd = () => {
    setModalAction("add");
    setIsModalOpen(true);
  };

  const handleOpenEdit = (index) => {
    const exp = experiences[index];
    setModalAction("edit");
    setActiveIndex(index);
    setExpForm({
      company: exp.company,
      role: exp.role,
      duration: exp.duration,
      location: exp.location,
      type: exp.type,
      description: exp.description,
      tech: exp.tech.join(", "),
    });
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
    const target = experiences[activeIndex];
    if (isFirebaseConfigured && target?.id) {
      setIsSaving(true);
      try {
        await deletePortfolioDoc(COLLECTION_NAME, target.id);
        closeAndReset();
      } catch (err) {
        alert(`Failed to delete experience: ${err.message}`);
      } finally {
        setIsSaving(false);
      }
      return;
    }
    setExperiences((prev) => prev.filter((_, i) => i !== activeIndex));
    closeAndReset();
  };

  const handleFormSubmit = async (e) => {
    e.preventDefault();
    const techArray = expForm.tech
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);

    const entry = {
      company: expForm.company,
      role: expForm.role,
      duration: expForm.duration,
      location: expForm.location,
      type: expForm.type,
      description: expForm.description,
      tech: techArray,
    };

    if (isFirebaseConfigured) {
      setIsSaving(true);
      try {
        if (modalAction === "edit") {
          const target = experiences[activeIndex];
          if (target?.id) {
            await updatePortfolioDoc(COLLECTION_NAME, target.id, entry);
          }
        } else {
          const minOrder = experiences.reduce(
            (min, item) => Math.min(min, item.order ?? 0),
            0
          );
          await addPortfolioDoc(COLLECTION_NAME, {
            ...entry,
            order: minOrder - 1,
          });
        }
        closeAndReset();
      } catch (err) {
        alert(`Failed to save experience: ${err.message}`);
      } finally {
        setIsSaving(false);
      }
      return;
    }

    if (modalAction === "edit") {
      setExperiences((prev) =>
        prev.map((item, i) => (i === activeIndex ? entry : item))
      );
    } else {
      setExperiences((prev) => [entry, ...prev]);
    }
    closeAndReset();
  };

  const closeAndReset = () => {
    setIsModalOpen(false);
    setIsAuthorized(false);
    setModalAction("");
    setEnteredKey("");
    setActiveIndex(null);
    setExpForm({
      company: "",
      role: "",
      duration: "",
      location: "",
      type: "Internship",
      description: "",
      tech: "",
    });
  };

  const needsKey =
    !isAuthorized &&
    (modalAction === "add" ||
      modalAction === "edit" ||
      modalAction === "delete");

  const typeBadgeClass = (type) => {
    switch (type) {
      case "Teaching Assistant": return "typeBadge typeTA";
      case "Full-time":          return "typeBadge typeFull";
      case "Part-time":          return "typeBadge typePart";
      case "Contract":           return "typeBadge typeContract";
      default:                   return "typeBadge typeInternship";
    }
  };

  return (
    <section className="experienceSection" id="experience">
      {/* Header */}
      <div className="expTitleRow">
        <h2 className="experienceTitle">
          Experienc
          <span className="expHeadingLastCharWrap">
            e
            {isAdmin && (
              <button
                className="addExpBtn"
                onClick={handleOpenAdd}
                title="Add new experience"
              >
                + Add Experience
              </button>
            )}
          </span>
        </h2>
      </div>
      <p className="experienceIntro">
        My professional journey — internships and work experience.
      </p>

      {/* Timeline */}
      <div className="timeline">
        {experiences.length === 0 ? (
          <p className="noExpText">No experience entries yet. Click "+ Add Experience" to get started.</p>
        ) : (
          experiences.map((exp, index) => (
            <div className="timelineItem" key={exp.id || index}>
              {/* Card */}
              <div className="expCard">
                {/* Top row */}
                <div className="expCardHeader">
                  <div className="expCardLeft">
                    <h3 className="expRole">{exp.role}</h3>
                    <span className="expCompany">@ {exp.company}</span>
                  </div>
                  <div className="expCardRight">
                    <span className={typeBadgeClass(exp.type)}>{exp.type}</span>
                    <span className="expDuration">{exp.duration}</span>
                    <span className="expLocation">📍 {exp.location}</span>
                  </div>
                </div>

                {/* Description */}
                <p className="expDescription">{exp.description}</p>

                {/* Tech badges */}
                {exp.tech.length > 0 && (
                  <div className="expTechStack">
                    {exp.tech.map((t, i) => (
                      <span key={i} className="expTechBadge">{t}</span>
                    ))}
                  </div>
                )}

                {/* Admin action tray (hover-reveal, admin only) */}
                {isAdmin && (
                  <div className="expActionTray">
                    <button
                      className="expActionBtn"
                      onClick={() => handleOpenEdit(index)}
                    >
                      Edit
                    </button>
                    <button
                      className="expActionBtn"
                      onClick={() => handleOpenDelete(index)}
                    >
                      Delete
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      {/* ── MODAL ───────────────────────────────────────────── */}
      {isModalOpen && (
        <div className="expModalOverlay">
          <div className="expModalContent">
            <button className="expModalCloseBtn" onClick={closeAndReset}>
              &times;
            </button>

            {/* Step 1 — Key verification */}
            {needsKey ? (
              <form onSubmit={handleVerifyKey} className="expModalForm">
                <h3>Admin Verification Required</h3>
                <p>
                  Enter your secret key to{" "}
                  <strong>{modalAction}</strong> this experience entry.
                </p>
                <input
                  type="password"
                  placeholder="Secret Key"
                  value={enteredKey}
                  onChange={(e) => setEnteredKey(e.target.value)}
                  required
                  className="expModalInput"
                />
                <button
                  type="submit"
                  className="expModalSubmitBtn"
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
              /* Step 2 — Add / Edit form */
              <form onSubmit={handleFormSubmit} className="expModalForm">
                <h3>
                  {modalAction === "edit"
                    ? "Edit Experience"
                    : "Add New Experience"}
                </h3>

                <div className="expFormGrid">
                  <div className="expFormGroup">
                    <label>Company / Organisation</label>
                    <input
                      type="text"
                      placeholder="e.g. Ascentium"
                      value={expForm.company}
                      onChange={(e) =>
                        setExpForm({ ...expForm, company: e.target.value })
                      }
                      required
                      className="expModalInput"
                    />
                  </div>

                  <div className="expFormGroup">
                    <label>Your Role / Title</label>
                    <input
                      type="text"
                      placeholder="e.g. Software Development Intern"
                      value={expForm.role}
                      onChange={(e) =>
                        setExpForm({ ...expForm, role: e.target.value })
                      }
                      required
                      className="expModalInput"
                    />
                  </div>

                  <div className="expFormGroup">
                    <label>Duration</label>
                    <input
                      type="text"
                      placeholder="e.g. Jun 2025 – Present"
                      value={expForm.duration}
                      onChange={(e) =>
                        setExpForm({ ...expForm, duration: e.target.value })
                      }
                      required
                      className="expModalInput"
                    />
                  </div>

                  <div className="expFormGroup">
                    <label>Location</label>
                    <input
                      type="text"
                      placeholder="e.g. Hyderabad / Remote"
                      value={expForm.location}
                      onChange={(e) =>
                        setExpForm({ ...expForm, location: e.target.value })
                      }
                      required
                      className="expModalInput"
                    />
                  </div>

                  <div className="expFormGroup">
                    <label>Employment Type</label>
                    <select
                      value={expForm.type}
                      onChange={(e) =>
                        setExpForm({ ...expForm, type: e.target.value })
                      }
                      className="expModalInput expModalSelect"
                    >
                      {EMP_TYPES.map(t => <option key={t}>{t}</option>)}
                    </select>
                  </div>

                  <div className="expFormGroup expFormGroupFull">
                    <label>Description</label>
                    <textarea
                      placeholder="Describe your responsibilities and achievements..."
                      value={expForm.description}
                      onChange={(e) =>
                        setExpForm({ ...expForm, description: e.target.value })
                      }
                      required
                      className="expModalInput expTextArea"
                    />
                  </div>

                  <div className="expFormGroup expFormGroupFull">
                    <label>Technologies Used (comma-separated)</label>
                    <input
                      type="text"
                      placeholder="React, Node.js, Python"
                      value={expForm.tech}
                      onChange={(e) =>
                        setExpForm({ ...expForm, tech: e.target.value })
                      }
                      className="expModalInput"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  className="expModalSubmitBtn"
                  disabled={isSaving}
                >
                  {isSaving
                    ? "Saving..."
                    : modalAction === "edit"
                    ? "Save Changes"
                    : "Add Experience"}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </section>
  );
};

export default Experience;
