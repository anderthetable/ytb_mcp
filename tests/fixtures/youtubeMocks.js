export function createMockYouTubeClient(overrides = {}) {
  const calls = [];

  const defaultVideos = {
    dQw4w9WgXcQ: {
      id: "dQw4w9WgXcQ",
      snippet: {
        title: "First Video",
        channelTitle: "Sample Channel",
        channelId: "UC_x5XG1OV2P6uZZ5FSM9Ttw",
        publishedAt: "2025-01-10T12:00:00Z",
        description: "First description",
        tags: ["mcp", "youtube"],
        thumbnails: {
          high: { url: "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg" }
        }
      },
      contentDetails: {
        duration: "PT3M33S"
      },
      statistics: {
        viewCount: "1000",
        likeCount: "50",
        commentCount: "10"
      }
    },
    jNQXAC9IVRw: {
      id: "jNQXAC9IVRw",
      snippet: {
        title: "Second Video (Comments Disabled)",
        channelTitle: "Sample Channel",
        channelId: "UC_x5XG1OV2P6uZZ5FSM9Ttw",
        publishedAt: "2025-01-11T12:00:00Z",
        description: "Second description",
        tags: ["youtube", "api"],
        thumbnails: {
          default: { url: "https://i.ytimg.com/vi/jNQXAC9IVRw/default.jpg" }
        }
      },
      contentDetails: {
        duration: "P1DT1H2M3S"
      },
      statistics: {
        viewCount: "250",
        likeCount: "5"
      }
    }
  };

  const defaultChannels = {
    UC_x5XG1OV2P6uZZ5FSM9Ttw: {
      id: "UC_x5XG1OV2P6uZZ5FSM9Ttw",
      snippet: {
        title: "Sample Channel",
        description: "Official channel",
        customUrl: "@samplechannel",
        publishedAt: "2015-05-01T00:00:00Z",
        thumbnails: {
          default: { url: "https://yt3.ggpht.com/default.jpg" },
          medium: { url: "https://yt3.ggpht.com/medium.jpg" },
          high: { url: "https://yt3.ggpht.com/high.jpg" }
        }
      },
      statistics: {
        hiddenSubscriberCount: false,
        subscriberCount: "42000",
        viewCount: "1234567",
        videoCount: "99"
      },
      contentDetails: {
        relatedPlaylists: {
          uploads: "UU_x5XG1OV2P6uZZ5FSM9Ttw"
        }
      }
    }
  };

  const client = {
    search: {
      async list(params) {
        calls.push({ resource: "search.list", params });
        if (overrides.searchList) {
          return overrides.searchList(params);
        }
        if (Array.isArray(params.type) && params.type.includes("channel")) {
          return {
            data: {
              nextPageToken: "CH_NEXT",
              items: [{ id: { channelId: "UC_x5XG1OV2P6uZZ5FSM9Ttw" } }]
            }
          };
        }
        return {
          data: {
            nextPageToken: "SEARCH_NEXT",
            items: [
              { id: { videoId: "dQw4w9WgXcQ" } },
              { id: { videoId: "jNQXAC9IVRw" } }
            ]
          }
        };
      }
    },
    videos: {
      async list(params) {
        calls.push({ resource: "videos.list", params });
        if (overrides.videosList) {
          return overrides.videosList(params);
        }
        if (params.chart === "mostPopular") {
          return {
            data: {
              nextPageToken: "TRENDING_NEXT",
              items: [defaultVideos.dQw4w9WgXcQ, defaultVideos.jNQXAC9IVRw]
            }
          };
        }
        const items = (params.id ?? [])
          .map(id => defaultVideos[id])
          .filter(Boolean);
        return { data: { items } };
      }
    },
    channels: {
      async list(params) {
        calls.push({ resource: "channels.list", params });
        if (overrides.channelsList) {
          return overrides.channelsList(params);
        }
        if (Array.isArray(params.id)) {
          return {
            data: {
              items: params.id.map(id => defaultChannels[id]).filter(Boolean)
            }
          };
        }
        return {
          data: {
            items: [defaultChannels.UC_x5XG1OV2P6uZZ5FSM9Ttw]
          }
        };
      }
    },
    playlists: {
      async list(params) {
        calls.push({ resource: "playlists.list", params });
        if (overrides.playlistsList) {
          return overrides.playlistsList(params);
        }
        return {
          data: {
            items: [
              {
                id: params.id?.[0] ?? "PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf",
                snippet: {
                  title: "Sample Playlist",
                  description: "Playlist description",
                  channelTitle: "Sample Channel",
                  channelId: "UC_x5XG1OV2P6uZZ5FSM9Ttw",
                  publishedAt: "2024-06-01T00:00:00Z",
                  tags: ["playlist"],
                  thumbnails: {
                    high: { url: "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg" }
                  }
                },
                contentDetails: {
                  itemCount: 2
                },
                status: {
                  privacyStatus: "public"
                }
              }
            ]
          }
        };
      }
    },
    playlistItems: {
      async list(params) {
        calls.push({ resource: "playlistItems.list", params });
        if (overrides.playlistItemsList) {
          return overrides.playlistItemsList(params);
        }
        return {
          data: {
            nextPageToken: "PAGE_2_TOKEN",
            items: [
              { contentDetails: { videoId: "jNQXAC9IVRw" } },
              { contentDetails: { videoId: "dQw4w9WgXcQ" } }
            ]
          }
        };
      }
    },
    commentThreads: {
      async list(params) {
        calls.push({ resource: "commentThreads.list", params });
        if (overrides.commentThreadsList) {
          return overrides.commentThreadsList(params);
        }
        return {
          data: {
            nextPageToken: "COMMENTS_PAGE_2",
            items: [
              {
                id: "UgxThread1",
                snippet: {
                  isPublic: true,
                  totalReplyCount: 3,
                  topLevelComment: {
                    id: "UgxComment1",
                    snippet: {
                      authorDisplayName: "Alice",
                      authorChannelId: { value: "UC_alice_12345678901234" },
                      textDisplay: "Great video!",
                      publishedAt: "2025-01-12T10:00:00Z",
                      updatedAt: "2025-01-12T10:00:00Z",
                      likeCount: 14
                    }
                  }
                },
                replies: {
                  comments: [
                    {
                      id: "UgxReply1",
                      snippet: {
                        authorDisplayName: "Bob",
                        authorChannelId: { value: "UC_bob_1234567890123456" },
                        textDisplay: "Agreed!",
                        publishedAt: "2025-01-12T11:00:00Z",
                        updatedAt: "2025-01-12T11:00:00Z",
                        likeCount: 2
                      }
                    }
                  ]
                }
              }
            ]
          }
        };
      }
    }
  };

  return { client, calls };
}
