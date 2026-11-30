use serde_json::{json, Value};

use super::client::linear_authorization;
use super::comments::{parse_linear_comment_create, parse_linear_issue_thread, valid_linear_id};
use super::graphql::{graphql_error_message, issue_filter};
use super::issues::{parse_linear_issue_details, parse_linear_issues, parse_linear_teams};
use super::model::LinearTeam;

#[test]
fn linear_authorization_sends_the_raw_api_key() {
    assert_eq!(linear_authorization(" lin_api_abc "), "lin_api_abc");
    assert_eq!(linear_authorization("Bearer lin_api_abc"), "lin_api_abc");
}

#[test]
fn issue_filter_assigned_open_teams() {
    let filter = issue_filter(
        true,
        "open",
        &[" team-1 ".into(), "".into(), "team-2".into()],
    );
    assert_eq!(
        filter,
        json!({
            "assignee": { "isMe": { "eq": true } },
            "team": { "id": { "in": ["team-1", "team-2"] } },
            "state": { "type": { "nin": ["completed", "canceled"] } }
        })
    );
}

#[test]
fn issue_filter_all_states_no_team() {
    let filter = issue_filter(false, "all", &[]);
    assert_eq!(filter, json!({}));
}

#[test]
fn parse_linear_teams_reads_nodes() {
    let data = json!({
        "teams": {
            "nodes": [
                { "id": "t1", "key": "ENG", "name": "Engineering" },
                { "id": "", "key": "SKIP", "name": "Skip" }
            ]
        }
    });
    let teams = parse_linear_teams(&data).unwrap();
    assert_eq!(
        teams,
        vec![LinearTeam {
            id: "t1".into(),
            key: "ENG".into(),
            name: "Engineering".into(),
        }]
    );
}

#[test]
fn parse_linear_issues_maps_fields() {
    let data = json!({
        "issues": {
            "nodes": [{
                "id": "issue-1",
                "identifier": "ENG-9",
                "number": 9,
                "title": "Fix auth",
                "url": "https://linear.app/acme/issue/ENG-9",
                "updatedAt": "2026-08-27T10:00:00.000Z",
                "state": { "name": "In Progress", "type": "started" },
                "team": { "id": "t1", "key": "ENG", "name": "Engineering" },
                "project": { "id": "p1", "name": "Billing" },
                "labels": { "nodes": [{ "name": "bug", "color": "#eb5757" }] },
                "assignee": { "displayName": "Maya", "name": "maya", "avatarUrl": "https://uploads.linear.app/maya.png" }
            }]
        }
    });
    let items = parse_linear_issues(&data).unwrap();
    assert_eq!(items.len(), 1);
    let item = &items[0];
    assert_eq!(item.provider, "linear");
    assert_eq!(item.kind, "linear");
    assert_eq!(item.identifier, "ENG-9");
    assert_eq!(item.number, 9);
    assert_eq!(item.state, "In Progress");
    assert_eq!(item.state_type, "started");
    assert_eq!(item.repo, "ENG");
    assert_eq!(item.team_id, "t1");
    assert_eq!(item.team_name, "Engineering");
    assert_eq!(item.project_id, "p1");
    assert_eq!(item.project_name, "Billing");
    assert_eq!(item.labels[0].color, "eb5757");
    assert_eq!(item.assignees[0].login, "Maya");
    assert_eq!(
        item.assignees[0].avatar_url,
        "https://uploads.linear.app/maya.png"
    );
    assert!(item.project_path.is_empty());
}

#[test]
fn parse_linear_issues_leaves_project_empty_when_unassigned() {
    let data = json!({
        "issues": {
            "nodes": [{
                "id": "issue-2",
                "identifier": "ENG-10",
                "number": 10,
                "title": "Loose issue",
                "team": { "id": "t1", "key": "ENG", "name": "Engineering" },
                "project": Value::Null
            }]
        }
    });
    let items = parse_linear_issues(&data).unwrap();
    assert_eq!(items.len(), 1);
    assert!(items[0].project_id.is_empty());
    assert!(items[0].project_name.is_empty());
}

#[test]
fn parse_linear_issue_details_prefers_creator() {
    let data = json!({
        "issue": {
            "description": "Steps to reproduce",
            "creator": { "name": "Ada", "avatarUrl": "https://uploads.linear.app/ada.png" },
            "assignee": { "displayName": "Maya" }
        }
    });
    let details = parse_linear_issue_details(&data).unwrap();
    assert_eq!(details.body, "Steps to reproduce");
    assert_eq!(details.author, "Ada");
    assert_eq!(
        details.author_avatar_url,
        "https://uploads.linear.app/ada.png"
    );
}

#[test]
fn parse_linear_issue_thread_nests_replies() {
    let data = json!({
        "issue": {
            "comments": {
                "pageInfo": { "hasNextPage": true },
                "nodes": [
                    {
                        "id": "c2",
                        "body": "Reply",
                        "createdAt": "2026-08-31T11:00:00.000Z",
                        "url": "https://linear.app/acme/issue/ENG-9#comment-c2",
                        "user": { "displayName": "Maya" },
                        "parent": { "id": "c1" }
                    },
                    {
                        "id": "c1",
                        "body": "Root",
                        "createdAt": "2026-08-31T10:00:00.000Z",
                        "url": "https://linear.app/acme/issue/ENG-9#comment-c1",
                        "user": { "name": "Ada", "avatarUrl": "https://uploads.linear.app/ada.png" }
                    },
                    {
                        "id": "c3",
                        "body": "Nested reply",
                        "createdAt": "2026-08-31T11:30:00.000Z",
                        "user": { "displayName": "Lin" },
                        "parent": { "id": "c2" }
                    }
                ]
            }
        }
    });
    let thread = parse_linear_issue_thread(&data).unwrap();
    assert!(thread.truncated);
    assert_eq!(thread.comments.len(), 1);
    assert_eq!(thread.comments[0].author, "Ada");
    assert_eq!(thread.comments[0].body, "Root");
    assert_eq!(thread.comments[0].replies.len(), 2);
    assert_eq!(thread.comments[0].replies[0].body, "Reply");
    assert_eq!(thread.comments[0].replies[1].body, "Nested reply");
}

#[test]
fn parse_linear_comment_create_reads_url() {
    let data = json!({
        "commentCreate": {
            "success": true,
            "comment": { "id": "c9", "url": "https://linear.app/acme/issue/ENG-9#comment-c9" }
        }
    });
    assert_eq!(
        parse_linear_comment_create(&data).unwrap(),
        "https://linear.app/acme/issue/ENG-9#comment-c9"
    );
    assert!(
        parse_linear_comment_create(&json!({ "commentCreate": { "success": false } })).is_err()
    );
}

#[test]
fn valid_linear_id_allows_uuids() {
    assert!(valid_linear_id("a1b2c3d4-e5f6-7890-abcd-ef1234567890"));
    assert!(!valid_linear_id(""));
    assert!(!valid_linear_id("id with space"));
}

#[test]
fn graphql_error_message_reads_first_error() {
    let body = r#"{"errors":[{"message":"Invalid token"}]}"#;
    assert_eq!(
        graphql_error_message(body).as_deref(),
        Some("Invalid token")
    );
}
