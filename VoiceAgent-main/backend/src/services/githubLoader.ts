import { Octokit } from "@octokit/rest";

let octokit: Octokit | null = null;

function getOctokit() {
  if (!octokit) {
    const token = process.env.GITHUB_TOKEN;
    console.log(`[GitHub] Token loaded: ${token ? 'YES' : 'NO'}`);
    octokit = new Octokit({
      auth: token || undefined,
    });
  }
  return octokit;
}

export interface RepoData {
  name: string;
  description: string;
  readme: string;
  contributing: string;
  topFiles: { name: string; content: string }[];
  commits: string[];
}

export async function loadGithubRepos(
  username: string
): Promise<RepoData[]> {

  const client = getOctokit();
  const reposResponse =
    await client.repos.listForUser({
      username,
      per_page: 100,
    });

  const repos = reposResponse.data;

  const result: RepoData[] = [];

  for (const repo of repos) {
    try {
      console.log(`Loading ${repo.name}`);

      let readme = "";
      let contributing = "";
      let topFiles: { name: string; content: string }[] = [];

      try {
        const readmeResponse =
          await client.repos.getReadme({
            owner: username,
            repo: repo.name,
          });

        readme = Buffer.from(
          readmeResponse.data.content,
          "base64"
        ).toString("utf-8");
      } catch {
        console.log(`No README for ${repo.name}`);
      }

      try {
        const contributingResponse =
          await client.repos.getContent({
            owner: username,
            repo: repo.name,
            path: "CONTRIBUTING.md",
          });

        if ("content" in contributingResponse.data) {
          contributing = Buffer.from(
            contributingResponse.data.content,
            "base64"
          ).toString("utf8");
        }
      } catch {
        // ignore
      }

      try {
        const contents =
          await client.repos.getContent({
            owner: username,
            repo: repo.name,
            path: "",
          });

        if (Array.isArray(contents.data)) {
          const sourceFiles = contents.data
            .filter(
              item =>
                item.type === "file" &&
                /\.(cpp|h|py|ts|tsx|js|java|go|rs)$/i.test(item.name)
            )
            .slice(0, 10);

          for (const file of sourceFiles) {
            try {
              const fileResponse =
                await client.repos.getContent({
                  owner: username,
                  repo: repo.name,
                  path: file.path,
                });

              if (
                !Array.isArray(fileResponse.data) &&
                "content" in fileResponse.data
              ) {
                const content = Buffer.from(
                  fileResponse.data.content,
                  "base64"
                ).toString("utf8");

                topFiles.push({ name: file.name, content });
              }
            } catch {
              // ignore individual file failures
            }
          }
        }
      } catch {}

      const commitsResponse =
        await client.repos.listCommits({
          owner: username,
          repo: repo.name,
          per_page: 100,
        });

      const commits =
        commitsResponse.data.map(
          c => c.commit.message
        );

      result.push({
        name: repo.name,
        description: repo.description || "",
        readme,
        contributing,
        topFiles,
        commits,
      });

    } catch (err) {
      console.error(
        `Failed repo ${repo.name}`,
        err
      );
    }
  }

  return result;
}