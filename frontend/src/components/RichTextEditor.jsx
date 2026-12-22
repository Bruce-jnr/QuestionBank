import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { EditorContent, useEditor, useEditorState } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { TableKit } from '@tiptap/extension-table';
import { editorDocument, readFraction, writeRichText } from '../utils/richText';
import { Fraction } from './fractionExtension';
import { RationaleImage } from './rationaleImageExtension';
import RationaleImageDialog from './RationaleImageDialog';
import './RichText.css';

const extensions = [
  StarterKit.configure({
    blockquote: false,
    code: false,
    codeBlock: false,
    heading: false,
    horizontalRule: false,
    link: false,
    strike: false,
  }),
  TableKit.configure({ table: { renderWrapper: true } }),
  Fraction,
];
const rationaleExtensions = [...extensions, RationaleImage];

const formatButtons = [
  ['bold', 'Bold', <b>B</b>, 'toggleBold'],
  ['italic', 'Italic', <i>I</i>, 'toggleItalic'],
  ['underline', 'Underline', <u>U</u>, 'toggleUnderline'],
  ['bulletList', 'Bulleted list', '• List', 'toggleBulletList'],
  ['orderedList', 'Numbered list', '1. List', 'toggleOrderedList'],
];

const tableButtons = [
  ['Add row', 'addRowAfter'],
  ['Remove row', 'deleteRow'],
  ['Add column', 'addColumnAfter'],
  ['Remove column', 'deleteColumn'],
  ['Delete table', 'deleteTable'],
];

function EditorButton({ children, disabled, label, onClick, pressed }) {
  return (
    <button
      aria-label={label}
      aria-pressed={pressed}
      disabled={disabled}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      title={label}
      type="button"
    >
      {children}
    </button>
  );
}

export default function RichTextEditor({ allowImages = false, className = '', disabled = false, label, onChange, placeholder, value }) {
  const id = useId();
  const fractionDialog = useRef(null);
  const fractionSelection = useRef(null);
  const imageDialog = useRef(null);
  const imageSelection = useRef(null);
  const [editingImage, setEditingImage] = useState(null);
  const editor = useEditor({
    extensions: allowImages ? rationaleExtensions : extensions,
    content: editorDocument(value),
    editable: !disabled,
    editorProps: {
      attributes: {
        'aria-labelledby': id,
        'aria-describedby': `${id}-math-hint`,
        'aria-multiline': 'true',
        'data-placeholder': placeholder,
        role: 'textbox',
      },
      handleClickOn: (_view, _pos, node, nodePos, _event, direct) => {
        if (!direct || node.type.name !== 'rationaleImage') return false;
        return editor.commands.setNodeSelection(nodePos);
      },
    },
    onUpdate: ({ editor: instance }) => {
      onChange(instance.getText().trim() ? writeRichText(instance.getJSON()) : '');
    },
  });
  const state = useEditorState({
    editor,
    selector: ({ editor: instance }) => ({
      active: formatButtons.map(([mark]) => Boolean(instance?.isActive(mark))),
      inTable: Boolean(instance?.isActive('table')),
      image: instance?.state.selection.node?.type.name === 'rationaleImage'
        ? instance.state.selection.node.attrs
        : null,
    }),
  });

  useEffect(() => {
    if (editor) editor.setEditable(!disabled, false);
  }, [disabled, editor]);

  function openFractionDialog() {
    const { from, to, node } = editor.state.selection;
    const fraction = node?.type.name === 'fraction' ? readFraction(node.attrs) : null;
    fractionSelection.current = { from, to };
    const dialog = fractionDialog.current;
    const fields = dialog.querySelector('form').elements;
    fields.numerator.value = fraction?.numerator ?? '';
    fields.denominator.value = fraction?.denominator ?? '';
    dialog.showModal();
    fields.numerator.focus();
    fields.numerator.select();
  }

  function insertFraction(event) {
    event.preventDefault();
    event.stopPropagation();
    const fields = event.currentTarget.elements;
    for (const field of [fields.numerator, fields.denominator]) {
      field.value = field.value.trim();
    }
    if (!event.currentTarget.reportValidity()) return;
    const attrs = readFraction({ numerator: fields.numerator.value, denominator: fields.denominator.value });
    if (!attrs) return;
    fractionDialog.current.close();
    editor.chain().focus().insertContentAt(fractionSelection.current, { type: 'fraction', attrs }).run();
  }

  function openImageDialog() {
    const { from, to } = editor.state.selection;
    imageSelection.current = { from, to };
    setEditingImage({ image: state?.image ?? null });
  }

  useEffect(() => {
    if (!editingImage || !imageDialog.current || imageDialog.current.open) return;
    imageDialog.current.showModal();
  }, [editingImage]);

  return (
    <div className={`rich-text-field ${className}`}>
      <span id={id}>{label}</span>
      <div className="rich-text-frame">
        <div aria-label={`${label} formatting`} className="rich-text-toolbar" role="group">
          {formatButtons.map(([mark, name, text, command], index) => (
            <EditorButton
              disabled={!editor || disabled}
              key={mark}
              label={name}
              onClick={() => editor.chain().focus()[command]().run()}
              pressed={state?.active[index] ?? false}
            >
              <span aria-hidden="true">{text}</span>
            </EditorButton>
          ))}
          <EditorButton disabled={!editor || disabled} label="Insert fraction" onClick={openFractionDialog}>
            Insert fraction
          </EditorButton>
          <EditorButton
            disabled={!editor || disabled || state?.inTable}
            label="Insert table"
            onClick={() => editor.chain().focus().insertTable({ rows: 3, cols: 2, withHeaderRow: true }).run()}
          >
            Insert table
          </EditorButton>
          {allowImages && (
            <EditorButton disabled={!editor || disabled} label={state?.image ? 'Edit image' : 'Insert image'} onClick={openImageDialog}>
              {state?.image ? 'Edit image' : 'Insert image'}
            </EditorButton>
          )}
        </div>
        {state?.inTable && (
          <div aria-label="Table options" className="rich-text-toolbar rich-text-table-actions" role="group">
            {tableButtons.map(([name, command]) => (
              <EditorButton
                disabled={disabled}
                key={command}
                label={name}
                onClick={() => editor.chain().focus()[command]().run()}
              >
                {name}
              </EditorButton>
            ))}
          </div>
        )}
        <EditorContent className="rich-text-content" editor={editor} />
      </div>
      <small className="rich-text-hint" id={`${id}-math-hint`}>
        Wrap equations in <code>{'\\[ … \\]'}</code> for a separate line or <code>{'\\( … \\)'}</code> for inline math.
      </small>
      {createPortal(
        <dialog aria-labelledby={`${id}-fraction-title`} className="confirmation-dialog" ref={fractionDialog}>
          <h2 id={`${id}-fraction-title`}>Insert fraction</h2>
          <form className="fraction-form" onSubmit={insertFraction}>
            <label>Numerator<input maxLength={32} name="numerator" required /></label>
            <label>Denominator<input maxLength={32} name="denominator" required /></label>
            <div className="confirmation-actions">
              <button onClick={() => fractionDialog.current.close()} type="button">Cancel</button>
              <button className="confirmation-submit" type="submit">Insert fraction</button>
            </div>
          </form>
        </dialog>,
        document.body,
      )}
      {allowImages && (
        <RationaleImageDialog
          dialogRef={imageDialog}
          image={editingImage?.image}
          onClose={() => setEditingImage(null)}
          onInsert={(attrs) => editor.chain().focus().insertContentAt(imageSelection.current, { type: 'rationaleImage', attrs }).run()}
          onRemove={() => editor.chain().focus().deleteRange(imageSelection.current).run()}
        />
      )}
    </div>
  );
}
