/**
 * Single model boundary for the user-link preview.
 *
 * The extracted UI pieces import this adapter instead of the inbox facade, so
 * splitting the preview does not add direct consumers to the shared model.
 */
export {
  formatRelativeTime,
  githubWorkItem,
  githubWorkItemDetails,
  peekGithubWorkItem,
  peekGithubWorkItemDetails,
  type GithubWorkItem,
  type GithubWorkItemDetails,
} from "../../inbox/model/githubTasks";
