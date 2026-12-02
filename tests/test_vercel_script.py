"""skills/devops/scripts/vercel.sh: the Vercel deploy target. Runs without an account (dry run)."""
import os
import stat
import subprocess
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "skills" / "devops" / "scripts" / "vercel.sh"


def run(args, cwd, env_extra=None, path_prefix=None):
    env = dict(os.environ, VERCEL_DRY_RUN="1", VERCEL_CLI="vercel")
    if path_prefix:
        env["PATH"] = f"{path_prefix}:{env['PATH']}"
    env.update(env_extra or {})
    return subprocess.run(["bash", str(SCRIPT), *args], cwd=cwd, env=env, capture_output=True, text=True, timeout=60)


class VercelScript(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.repo = Path(self.tmp.name)
        subprocess.run(["git", "init", "-q", str(self.repo)], check=True)
        self.app = self.repo / "apps" / "demo"
        self.app.mkdir(parents=True)
        (self.app / "vercel.json").write_text("{}")
        self.bin = self.repo / "bin"
        self.bin.mkdir()

    def tearDown(self):
        self.tmp.cleanup()

    def fake_node(self, major):
        node = self.bin / "node"
        node.write_text(f"#!/bin/sh\necho {major}\n")
        node.chmod(node.stat().st_mode | stat.S_IEXEC)

    def test_script_is_valid_bash_and_executable(self):
        self.assertEqual(subprocess.run(["bash", "-n", str(SCRIPT)]).returncode, 0)
        self.assertTrue(os.access(SCRIPT, os.X_OK))

    def test_setup_links_connects_git_and_sets_root_and_branch(self):
        self.fake_node(22)
        r = run(["setup", "--project", "demo", "--branch", "feature/x", "--scope", "team"], self.app, path_prefix=self.bin)
        self.assertEqual(r.returncode, 0, r.stderr)
        lines = [l for l in r.stdout.splitlines() if l.startswith("+")]
        self.assertEqual(lines[0], "+ vercel link --yes --project demo --scope team")
        self.assertEqual(lines[1], f"+ vercel link --yes --project demo --cwd {self.repo.resolve()} --scope team")
        self.assertEqual(lines[2], "+ vercel git connect --yes")
        lines = lines[1:]
        self.assertIn("project update demo --root-directory apps/demo --git-branch feature/x --framework other --node-version 22.x --yes --scope team", lines[2])

    def test_setup_refuses_missing_arguments_and_bad_names(self):
        self.fake_node(22)
        self.assertIn("--branch", run(["setup", "--project", "demo"], self.app, path_prefix=self.bin).stderr)
        self.assertIn("--project", run(["setup", "--branch", "main"], self.app, path_prefix=self.bin).stderr)
        self.assertNotEqual(run(["setup", "--project", "Bad Name;rm", "--branch", "main"], self.app, path_prefix=self.bin).returncode, 0)

    def test_old_node_is_refused_with_the_fix(self):
        self.fake_node(18)
        r = run(["setup", "--project", "demo", "--branch", "main"], self.app, path_prefix=self.bin)
        self.assertNotEqual(r.returncode, 0)
        self.assertIn("Node 20 or newer", r.stderr)

    def test_deploy_rollback_and_promote(self):
        self.fake_node(22)
        top = str(self.repo.resolve())
        self.assertIn(f"+ vercel deploy --prod --yes --cwd {top}", run(["deploy"], self.app, path_prefix=self.bin).stdout)   # from the repo root
        self.assertIn(f"+ vercel deploy --yes --cwd {top}", run(["deploy", "--preview"], self.app, path_prefix=self.bin).stdout)
        self.assertIn("+ vercel rollback --yes", run(["rollback"], self.app, path_prefix=self.bin).stdout)
        self.assertIn("+ vercel promote https://x.vercel.app --yes", run(["promote", "https://x.vercel.app"], self.app, path_prefix=self.bin).stdout)
        self.assertNotEqual(run(["promote", "not-a-url"], self.app, path_prefix=self.bin).returncode, 0)

    def test_no_token_is_ever_read_or_requested(self):
        text = SCRIPT.read_text()
        self.assertNotRegex(text, r"VERCEL_TOKEN|--token")


if __name__ == "__main__":
    unittest.main()
