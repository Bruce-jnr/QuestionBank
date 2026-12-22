import { useEffect, useState } from 'react'
import PublicLayout from '../components/PublicLayout'
import ButtonLoader from '../components/ButtonLoader'
import PostImage from '../components/PostImage'
import RichTextContent from '../components/RichTextContent'
import { createComment, getComments, getPost, upvoteComment } from '../services/api'
import { formatDate } from '../utils/formatDate'

export default function ArticlePage() {
  const slug = new URLSearchParams(window.location.search).get('slug')
  const [post, setPost] = useState(null)
  const [comments, setComments] = useState([])
  const [error, setError] = useState('')
  const [form, setForm] = useState({ author_name: '', author_email: '', content: '' })
  const [submitting, setSubmitting] = useState(false)
  const [upvotingId, setUpvotingId] = useState(null)

  useEffect(() => {
    if (!slug) return
    getPost(slug).then(({ post: foundPost }) => {
      setPost(foundPost)
      return getComments(foundPost.id)
    }).then((data) => setComments(data.comments || [])).catch((requestError) => setError(requestError.message))
  }, [slug])

  async function submitComment(event) {
    event.preventDefault()
    setSubmitting(true)
    try {
      await createComment({ ...form, post_id: post.id })
      setForm({ author_name: '', author_email: '', content: '' })
      setError('Your comment was submitted for review.')
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSubmitting(false)
    }
  }

  async function upvote(id) {
    setUpvotingId(id)
    try {
      await upvoteComment(id)
      setComments((items) => items.map((item) => item.id === id ? { ...item, upvotes: item.upvotes + 1 } : item))
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setUpvotingId(null)
    }
  }

  if (!post) return <PublicLayout><section className="page-section"><p className="empty-state">{error || 'Loading article...'}</p></section></PublicLayout>

  return (
    <PublicLayout>
      <article className="article-page">
        <span className="category-label">{post.category}</span>
        <h1>{post.title}</h1>
        <div className="article-meta">By {post.author_name || 'CBRUCENCLEX'} | {formatDate(post.published_at)}</div>
        <PostImage className="article-image" src={post.featured_image} />
        <RichTextContent className="article-content" value={post.content} />
        <section className="comments-section"><h2>Join the discussion</h2><form className="stacked-form" onSubmit={submitComment}><div className="form-row"><input required placeholder="Your name" value={form.author_name} onChange={(event) => setForm({ ...form, author_name: event.target.value })} /><input placeholder="Email" type="email" value={form.author_email} onChange={(event) => setForm({ ...form, author_email: event.target.value })} /></div><textarea required placeholder="Write a comment" value={form.content} onChange={(event) => setForm({ ...form, content: event.target.value })} /><button aria-busy={submitting} disabled={submitting} type="submit"><ButtonLoader loading={submitting} loadingText="Submitting...">Submit comment</ButtonLoader></button></form>{error && <p className="form-note">{error}</p>}<div className="comment-list">{comments.map((comment) => <article key={comment.id}><strong>{comment.author_name}</strong><p>{comment.content}</p><button aria-busy={upvotingId === comment.id} disabled={upvotingId !== null} onClick={() => upvote(comment.id)} type="button"><ButtonLoader loading={upvotingId === comment.id} loadingText="Saving...">Helpful {comment.upvotes || 0}</ButtonLoader></button></article>)}</div></section>
      </article>
    </PublicLayout>
  )
}
