import { useId, useState } from 'react';
import { createPortal } from 'react-dom';
import ButtonLoader from './ButtonLoader';
import { uploadQuestionImage } from '../services/api';
import { readRationaleImage } from '../utils/richText';

export default function RationaleImageDialog({ dialogRef, image, onClose, onInsert, onRemove }) {
  const title = useId();
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventDefault();
    event.stopPropagation();
    if (uploading) return;
    const form = event.currentTarget;
    const values = new FormData(form);
    const alt = String(values.get('alt') ?? '').trim();
    const caption = String(values.get('caption') ?? '').trim();
    if (!alt) {
      setError('Describe the image for students who use screen readers.');
      form.elements.alt.focus();
      return;
    }
    const file = values.get('image');
    if (!image && (!file?.size || file.size > 5 * 1024 * 1024)) {
      setError('Choose an image that is 5 MB or smaller.');
      return;
    }

    setError('');
    setUploading(true);
    try {
      const { key, src } = image ?? await uploadQuestionImage(file).then(({ key, url }) => ({ key, src: url }));
      const attrs = { key, src, alt, caption };
      if (!image && !readRationaleImage(attrs)) throw new Error('The image service did not return a valid image.');
      if (!onInsert(attrs)) throw new Error('Unable to insert the image at this position.');
      dialogRef.current.close();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setUploading(false);
    }
  }

  return createPortal(
    <dialog
      aria-labelledby={title}
      className="confirmation-dialog"
      onCancel={(event) => { if (uploading) event.preventDefault(); }}
      onClose={(event) => {
        event.currentTarget.querySelector('form').reset();
        setError('');
        onClose();
      }}
      ref={dialogRef}
    >
      <h2 id={title}>{image ? 'Edit rationale image' : 'Insert rationale image'}</h2>
      <form className="rationale-image-form stacked-form" key={image?.key || 'upload'} onSubmit={submit}>
        {!image && (
          <label>
            Image file
            <input accept="image/jpeg,image/png,image/gif,image/webp" disabled={uploading} name="image" required type="file" />
          </label>
        )}
        <label>
          Image description
          <input defaultValue={image?.alt} disabled={uploading} maxLength={240} name="alt" required />
        </label>
        <label>
          Caption (optional)
          <input defaultValue={image?.caption} disabled={uploading} maxLength={240} name="caption" />
        </label>
        {!image && <small>JPEG, PNG, GIF, or WebP. Maximum 5 MB.</small>}
        {error && <p className="confirmation-error" role="alert">{error}</p>}
        <div className="confirmation-actions">
          {image && <button disabled={uploading} onClick={() => { onRemove(); dialogRef.current.close(); }} type="button">Remove</button>}
          <button disabled={uploading} onClick={() => dialogRef.current.close()} type="button">Cancel</button>
          <button aria-busy={uploading} className="confirmation-submit" disabled={uploading} type="submit">
            <ButtonLoader loading={uploading} loadingText="Uploading…">{image ? 'Save details' : 'Upload and insert'}</ButtonLoader>
          </button>
        </div>
      </form>
    </dialog>,
    document.body,
  );
}
