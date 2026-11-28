import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AppShell } from "./AppShell";

describe("AppShell", () => {
  it("renders left navigation, conversation empty state, and workspace tabs", () => {
    render(<AppShell workspaceTitle="Test Workspace" />);
    expect(screen.getByText("ResearchGraph")).toBeInTheDocument();
    expect(screen.getByText("Test Workspace")).toBeInTheDocument();
    expect(screen.getByText("Begin with a research question")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Graph/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Sources/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Timeline/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: /Sources/i }));
    expect(screen.getByText("Empty sources view")).toBeInTheDocument();
  });
});

