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
          "min-h-[96px] rounded-[10px] border border-sage-support bg-ivory px-3.5 py-2.5 text-[16px] leading-relaxed text-forest-deep focus:outline-none",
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
    <div className="space-y-2">
      <EditorContent editor={editor} />
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => onSave(editor.getText())}
          className="rounded-[10px] border border-sage-support bg-sage-pale px-3.5 py-1.5 text-[15px] font-bold text-forest-deep hover:bg-sage-support"
        >
          Save note
        </button>
      </div>
    </div>
  );
}

