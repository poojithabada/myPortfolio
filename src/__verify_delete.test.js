import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import { AdminProvider } from "./context/AdminContext";
import Certifications from "./components/Certifications";
import Contact from "./components/Contact";
import Experience from "./components/Experience";
import Projects from "./components/Projects";

jest.mock("./firebase/config", () => ({
  isFirebaseConfigured: false,
  db: null,
  storage: null,
}));

const TEST_SECRET = "test-secret-key-123";

function renderWithAdmin(ui, unlocked = true) {
  process.env.REACT_APP_SECRET_KEY = TEST_SECRET;
  sessionStorage.clear();
  localStorage.clear();
  if (unlocked) {
    sessionStorage.setItem("portfolio_admin_unlocked", "true");
  }
  return render(<AdminProvider>{ui}</AdminProvider>);
}

beforeEach(() => {
  jest.spyOn(window, "alert").mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
  sessionStorage.clear();
  localStorage.clear();
});

describe("Certifications delete flow", () => {
  test("hides delete buttons when admin is locked", () => {
    renderWithAdmin(<Certifications />, false);
    expect(screen.queryByRole("button", { name: /delete/i })).not.toBeInTheDocument();
  });

  test("deletes certificate after secret key verification and hides See more when <= 6 remain", async () => {
    renderWithAdmin(<Certifications />, true);

    expect(screen.getByRole("button", { name: /see more/i })).toBeInTheDocument();

    const deleteBtns = screen.getAllByRole("button", { name: /delete /i });
    expect(deleteBtns.length).toBe(6);

    fireEvent.click(deleteBtns[0]);
    expect(screen.getByText(/Static Website/i)).toBeInTheDocument();

    // Wrong key denied
    const keyInput = screen.getByPlaceholderText("Secret Key");
    fireEvent.change(keyInput, { target: { value: "wrong" } });
    fireEvent.click(screen.getByRole("button", { name: /confirm delete/i }));
    expect(window.alert).toHaveBeenCalledWith("Invalid Secret Key! Access Denied.");
    expect(screen.getByAltText("Static Website")).toBeInTheDocument();

    // Correct key deletes
    fireEvent.change(keyInput, { target: { value: TEST_SECRET } });
    fireEvent.click(screen.getByRole("button", { name: /confirm delete/i }));

    await waitFor(() => {
      expect(screen.queryByAltText("Static Website")).not.toBeInTheDocument();
    });

    const saved = JSON.parse(localStorage.getItem("my_portfolio_certs"));
    expect(saved.some((c) => c.name === "Static Website")).toBe(false);
    expect(saved.length).toBe(8);
  });
});

describe("My Achievements (Contact) delete flow", () => {
  test("hides delete buttons when admin is locked", () => {
    renderWithAdmin(<Contact />, false);
    expect(screen.queryByRole("button", { name: /delete/i })).not.toBeInTheDocument();
  });

  test("deletes achievement after secret key verification and shows empty state when all removed", async () => {
    renderWithAdmin(<Contact />, true);

    for (const name of [
      "Teaching Assistant – NxtWave",
      "Gen AI Workshop",
      "Data Analytics Workshop",
      "Cyber Security Workshop",
    ]) {
      const btn = screen.getByRole("button", { name: `Delete ${name}` });
      fireEvent.click(btn);
      expect(screen.getByText(new RegExp(name))).toBeInTheDocument();
      fireEvent.change(screen.getByPlaceholderText("Secret Key"), {
        target: { value: TEST_SECRET },
      });
      fireEvent.click(screen.getByRole("button", { name: /confirm delete/i }));
      await waitFor(() => {
        expect(screen.queryByAltText(name)).not.toBeInTheDocument();
      });
    }

    expect(screen.getByText("No achievements added yet.")).toBeInTheDocument();
  });
});

describe("Experience delete flow", () => {
  test("deletes an experience entry after secret key verification", async () => {
    renderWithAdmin(<Experience />, true);

    expect(screen.getByText("Software Development Engineer")).toBeInTheDocument();
    const deleteBtns = screen.getAllByRole("button", { name: "Delete" });
    fireEvent.click(deleteBtns[0]);
    fireEvent.change(screen.getByPlaceholderText("Secret Key"), {
      target: { value: TEST_SECRET },
    });
    fireEvent.click(screen.getByRole("button", { name: /confirm delete/i }));

    await waitFor(() => {
      expect(screen.queryByText("Software Development Engineer")).not.toBeInTheDocument();
    });
  });
});

describe("Projects delete flow", () => {
  test("deletes a project and a category after secret key verification", async () => {
    renderWithAdmin(<Projects />, true);

    // Delete first project ("Building EduReach — Agentic College Chatbot")
    expect(screen.getByText("Building EduReach — Agentic College Chatbot")).toBeInTheDocument();
    const projectDeleteBtns = screen.getAllByRole("button", { name: "Delete" });
    fireEvent.click(projectDeleteBtns[0]);
    fireEvent.change(screen.getByPlaceholderText("Secret Key"), {
      target: { value: TEST_SECRET },
    });
    fireEvent.click(screen.getByRole("button", { name: /confirm delete/i }));

    await waitFor(() => {
      expect(screen.queryByText("Building EduReach — Agentic College Chatbot")).not.toBeInTheDocument();
    });

    // Delete first category ("LLMs & Gen AI")
    expect(screen.getByText("LLMs & Gen AI")).toBeInTheDocument();
    const catDeleteBtns = screen.getAllByRole("button", { name: "Delete Category" });
    fireEvent.click(catDeleteBtns[0]);
    fireEvent.change(screen.getByPlaceholderText("Secret Key"), {
      target: { value: TEST_SECRET },
    });
    fireEvent.click(screen.getByRole("button", { name: /confirm delete/i }));

    await waitFor(() => {
      expect(screen.queryByText("LLMs & Gen AI")).not.toBeInTheDocument();
    });
  });
});
