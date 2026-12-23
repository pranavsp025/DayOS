import { EditorContent, useEditor, useEditorState } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { TaskItem, TaskList } from '@tiptap/extension-list'
import { Placeholder } from '@tiptap/extensions'
import {
  Bold, Heading2, Italic, List, ListChecks, ListOrdered, Minus, Strikethrough, Underline,
  type LucideIcon,
} from 'lucide-react'

interface Props { value: string; onChange: (html: string) => void }

export default function NoteEditor({ value, onChange }: Props) {
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: { levels: [2, 3] }, link: false, codeBlock: false }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Placeholder.configure({ placeholder: 'Notes, sections, checklist…' }),
    ],
    content: value,
    editorProps: { attributes: { class: 'note-content min-h-28 max-h-56 overflow-y-auto px-3 py-2 text-sm outline-none' } },
    onUpdate: ({ editor }) => onChange(editor.isEmpty ? '' : editor.getHTML()),
  })

  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => e && {
      bold: e.isActive('bold'), italic: e.isActive('italic'), underline: e.isActive('underline'),
      strike: e.isActive('strike'), h: e.isActive('heading'), bullet: e.isActive('bulletList'),
      ordered: e.isActive('orderedList'), task: e.isActive('taskList'),
    },
  })
  if (!editor || !s) return null
  const c = () => editor.chain().focus()

  const tools: [LucideIcon, string, boolean, () => void][] = [
    [Heading2, 'Section heading', s.h, () => c().toggleHeading({ level: 2 }).run()],
    [Bold, 'Bold (Ctrl+B)', s.bold, () => c().toggleBold().run()],
    [Italic, 'Italic (Ctrl+I)', s.italic, () => c().toggleItalic().run()],
    [Underline, 'Underline (Ctrl+U)', s.underline, () => c().toggleUnderline().run()],
    [Strikethrough, 'Strikethrough', s.strike, () => c().toggleStrike().run()],
    [List, 'Bullet list', s.bullet, () => c().toggleBulletList().run()],
    [ListOrdered, 'Numbered list', s.ordered, () => c().toggleOrderedList().run()],
    [ListChecks, 'Checklist', s.task, () => c().toggleTaskList().run()],
    [Minus, 'Divider', false, () => c().setHorizontalRule().run()],
  ]

  return (
    <div className="rounded-xl border border-line bg-card transition-colors focus-within:border-accent">
      <div className="flex flex-wrap gap-0.5 border-b border-line p-1">
        {tools.map(([Icon, label, active, run], i) => (
          <button key={label} type="button" title={label} onClick={run}
            className={`grid h-7 w-7 place-items-center rounded-lg transition-colors ${i === 1 || i === 5 || i === 8 ? 'ml-1' : ''}
              ${active ? 'bg-accent/20 text-accent' : 'text-muted hover:bg-hover hover:text-fg'}`}>
            <Icon size={15} />
          </button>
        ))}
      </div>
      <EditorContent editor={editor} />
    </div>
  )
}
