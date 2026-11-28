"use client";

import React, { useEffect } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";

interface TiptapNoteEditorProps {
  value: string;
  onSave: (text: string) => void;
}

export function TiptapNoteEditor({ value, onSave }: TiptapNoteEditorProps) {
  const editor = useEditor({
    extensions: [StarterKit],
    content: value || "<p></p>",
    immediatelyRender: false,
    editorProps: {
      attributes: {
        class:
          "min-h-[84px] rounded-[10px] border border-sage-support bg-ivory px-3 py-2 text-xs leading-relaxed text-forest-deep focus:outline-none",
      },
    },
  });

  useEffect(() => {
    if (editor && value !== editor.getText()) {
      editor.commands.setContent(value ? `<p>${value}</p>` : "<p></p>");
    }
  }, [value, editor]);

  if (!editor) return null;

  return (
    <div className="space-y-1.5">
      <EditorContent editor={editor} />
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => onSave(editor.getText())}
          className="rounded-[8px] border border-sage-support bg-sage-pale px-2.5 py-1 text-[11px] font-medium text-forest-deep hover:bg-sage-support"
        >
          Save note
        </button>
      </div>
    </div>
  );
}

