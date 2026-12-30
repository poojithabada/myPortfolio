import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import "./AdminContext.css";

const AdminContext = createContext({
  isAdmin: false,
  lockAdmin: () => {},
  openUnlockModal: () => {},
});

const ADMIN_SESSION_KEY = "portfolio_admin_unlocked";

export const AdminProvider = ({ children }) => {
  const SECRET_KEY = process.env.REACT_APP_SECRET_KEY;

  const [isAdmin, setIsAdmin] = useState(() => {
    try {
      return sessionStorage.getItem(ADMIN_SESSION_KEY) === "true";
    } catch {
      return false;
    }
  });

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [enteredKey, setEnteredKey] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const unlockAdmin = useCallback(() => {
    setIsAdmin(true);
    try {
      sessionStorage.setItem(ADMIN_SESSION_KEY, "true");
    } catch {
      // ignore storage errors
    }
  }, []);

  const lockAdmin = useCallback(() => {
    setIsAdmin(false);
    try {
      sessionStorage.removeItem(ADMIN_SESSION_KEY);
    } catch {
      // ignore storage errors
    }
  }, []);

  const openUnlockModal = useCallback(() => {
    setEnteredKey("");
    setErrorMsg("");
    setIsModalOpen(true);
  }, []);

  const closeUnlockModal = useCallback(() => {
    setIsModalOpen(false);
    setEnteredKey("");
    setErrorMsg("");
  }, []);

  // Secret URL parameter support: ?admin=<SECRET_KEY>
  useEffect(() => {
    if (!SECRET_KEY) return;
    try {
      const params = new URLSearchParams(window.location.search);
      const urlKey = params.get("admin");
      if (urlKey !== null) {
        if (urlKey === SECRET_KEY) {
          unlockAdmin();
        }
        // Strip the secret key from the visible URL immediately
        params.delete("admin");
        const query = params.toString();
        const cleanUrl =
          window.location.pathname +
          (query ? `?${query}` : "") +
          window.location.hash;
        window.history.replaceState({}, document.title, cleanUrl);
      }
    } catch {
      // ignore URL parsing errors
    }
  }, [SECRET_KEY, unlockAdmin]);

  // Secret keyboard shortcut: Ctrl+Shift+A (or Cmd+Shift+A on Mac)
  // Opens unlock modal when locked, or locks admin mode when already unlocked.
  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "a") {
        e.preventDefault();
        if (isAdmin) {
          lockAdmin();
        } else {
          openUnlockModal();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isAdmin, lockAdmin, openUnlockModal]);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (SECRET_KEY && enteredKey === SECRET_KEY) {
      unlockAdmin();
      closeUnlockModal();
    } else {
      setErrorMsg("Invalid secret key.");
      setEnteredKey("");
    }
  };

  return (
    <AdminContext.Provider value={{ isAdmin, lockAdmin, openUnlockModal }}>
      {children}

      {isModalOpen && (
        <div className="adminUnlockOverlay" onClick={closeUnlockModal}>
          <div
            className="adminUnlockContent"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              className="adminUnlockCloseBtn"
              onClick={closeUnlockModal}
              aria-label="Close"
            >
              &times;
            </button>
            <form onSubmit={handleSubmit} className="adminUnlockForm">
              <h3>Admin Access</h3>
              <p>Enter your secret key to unlock editing controls.</p>
              <input
                type="password"
                placeholder="Secret Key"
                value={enteredKey}
                onChange={(e) => {
                  setEnteredKey(e.target.value);
                  if (errorMsg) setErrorMsg("");
                }}
                required
                autoFocus
                className="adminUnlockInput"
              />
              {errorMsg && <span className="adminUnlockError">{errorMsg}</span>}
              <button type="submit" className="adminUnlockSubmitBtn">
                Unlock
              </button>
            </form>
          </div>
        </div>
      )}
    </AdminContext.Provider>
  );
};

export const useAdmin = () => useContext(AdminContext);
